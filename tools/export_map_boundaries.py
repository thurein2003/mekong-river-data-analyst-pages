#!/usr/bin/env python3
"""Build the simplified public map overlays from publisher shapefiles.

Requires Python 3.9+, pyshp 3.0.3 and Shapely 2.0.7.
Run python tools/export_map_boundaries.py --cache-dir PATH from the Pages checkout.
The cache contains the original archives and should remain outside docs/.
"""

import argparse
import json
from collections import defaultdict
from pathlib import Path
from shutil import copyfileobj
from urllib.request import urlopen
from zipfile import ZipFile

import shapefile
from shapely import box, get_parts, make_valid, set_precision
from shapely.geometry import LineString, mapping, shape
from shapely.ops import linemerge, unary_union


SOURCES = {
    "admin0": {
        "name": "Natural Earth · Admin 0 countries, 1:50m",
        "source_url": "https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/",
        "download_url": "https://naturalearth.s3.amazonaws.com/50m_cultural/ne_50m_admin_0_countries.zip",
        "license": "Public domain",
        "license_url": "https://www.naturalearthdata.com/about/terms-of-use/",
        "attribution": "Made with Natural Earth",
    },
    "admin1": {
        "name": "Natural Earth · Admin 1 states and provinces, 1:10m",
        "source_url": "https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/",
        "download_url": "https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_1_states_provinces.zip",
        "license": "Public domain",
        "license_url": "https://www.naturalearthdata.com/about/terms-of-use/",
        "attribution": "Made with Natural Earth",
    },
    "natural-earth-rivers": {
        "name": "Natural Earth · Rivers and lake centerlines, 1:10m",
        "source_url": "https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-rivers-lake-centerlines/",
        "download_url": "https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_rivers_lake_centerlines.zip",
        "license": "Public domain",
        "license_url": "https://www.naturalearthdata.com/about/terms-of-use/",
        "attribution": "Made with Natural Earth",
    },
    "gms-rivers": {
        "name": "Greater Mekong Subregion rivers",
        "source_url": "https://data.opendevelopmentmekong.net/en/dataset/greater-mekong-subregion-rivers",
        "download_url": "https://data.opendevelopmentmekong.net/dataset/cfecb63e-f050-43f6-b5b3-c6213bb036c1/resource/ce5d37ef-6586-41b0-88af-0c570bd5ed2d/download/gmsriversadb.zip",
        "license": "CC BY 4.0",
        "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": "ADB Environment Operations Center and FAO via Open Development Mekong",
    },
    "basin": {
        "name": "World Bank · Major River Basins of the World",
        "source_url": "https://datacatalog.worldbank.org/infrastructure-data/search/dataset/0041426/major-river-basins-of-the-world",
        "download_url": "https://datacatalogfiles.worldbank.org/ddh-published/0041426/1/DR0051689/major_basins_of_the_world_0_0_0.zip",
        "license": "CC BY 4.0",
        "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": "World Bank, Major River Basins of the World",
    },
}

COUNTRIES = {
    "CHN": ("CN", "China"),
    "MMR": ("MM", "Myanmar"),
    "THA": ("TH", "Thailand"),
    "LAO": ("LA", "Laos"),
    "KHM": ("KH", "Cambodia"),
    "VNM": ("VN", "Vietnam"),
}

MAINSTEM_IDS = {35: "Za Qu", 40: "Lancang", 46: "Mekong"}
TRIBUTARY_IDS = {
    486: "Nam Ou",
    537: "Sekong",
    608: "Srepok",
    674: "Nam Ngum",
    734: "Mun",
    735: "Chi",
    1001: "Tonlé Sap",
}


def records(cache, key):
    """Read the shapefile members without unpacking the archive to disk."""
    path = cache / f"{key}.zip"
    if not path.exists():
        print(f"Downloading {SOURCES[key]['name']}")
        part = path.with_suffix(".zip.part")
        with urlopen(SOURCES[key]["download_url"], timeout=60) as response, part.open("wb") as file:
            copyfileobj(response, file)
        part.replace(path)
    with ZipFile(path) as archive:
        filename = next(name for name in archive.namelist() if name.endswith(".shp"))
        root = filename[:-4]
        with archive.open(filename) as shp, archive.open(root + ".shx") as shx, archive.open(root + ".dbf") as dbf:
            with shapefile.Reader(shp=shp, shx=shx, dbf=dbf, encodingErrors="replace") as reader:
                yield from reader.iterShapeRecords()


def feature(layer, name, geometry, source_key, **properties):
    source = SOURCES[source_key]
    geometry_json = mapping(geometry)
    geometry_json["coordinates"] = round_coordinates(geometry_json["coordinates"])
    return {
        "type": "Feature",
        "geometry": geometry_json,
        "properties": {
            "layer": layer,
            "name": name,
            "source_id": source_key,
            "source_url": source["source_url"],
            "license": source["license"],
            **properties,
        },
    }


def round_coordinates(parts):
    return tuple(round(part, 5) if isinstance(part, (int, float)) else round_coordinates(part) for part in parts)


def simplify(geometry, tolerance):
    return set_precision(geometry.simplify(tolerance, preserve_topology=True), 0.00001)


def polygon(shape_record, tolerance):
    geometry = make_valid(shape(shape_record.shape.__geo_interface__))
    parts = [part for part in get_parts(geometry) if part.geom_type in ("Polygon", "MultiPolygon")]
    return simplify(unary_union(parts), tolerance)


def administrative_features(cache, focus):
    for item in records(cache, "admin0"):
        record = item.record
        code = record["ADM0_A3"]
        if code in COUNTRIES:
            country_code, name = COUNTRIES[code]
            yield feature("country", name, polygon(item, 0.035), "admin0", country_code=country_code,
                          context="Generalized national boundary")

    for item in records(cache, "admin1"):
        record = item.record
        code = record["adm0_a3"]
        if code not in COUNTRIES or not box(*item.shape.bbox).intersects(focus):
            continue
        boundary = polygon(item, 0.018)
        if boundary.is_empty or not boundary.intersects(focus):
            continue
        country_code, country_name = COUNTRIES[code]
        name = record["name_en"] or record["name"]
        aliases = [alias for alias in {record["name"], record["name_local"], record["name_vi"], record["name_zh"]}
                   if alias and alias not in (name, "-99")]
        yield feature("province", name, boundary, "admin1", country_code=country_code,
                      context=country_name, aliases=sorted(aliases))


def waterways_and_direction(cache):
    named_lines = defaultdict(list)
    for item in records(cache, "natural-earth-rivers"):
        river_id = item.record["rivernum"]
        if river_id in MAINSTEM_IDS or river_id in TRIBUTARY_IDS:
            named_lines[river_id].append(shape(item.shape.__geo_interface__))

    missing = (MAINSTEM_IDS.keys() | TRIBUTARY_IDS.keys()) - named_lines.keys()
    if missing:
        raise ValueError(f"Natural Earth river identifiers missing from this source version: {sorted(missing)}")

    main_geometries = []
    for river_id, lines in sorted(named_lines.items()):
        mainstem = river_id in MAINSTEM_IDS
        name = MAINSTEM_IDS[river_id] if mainstem else TRIBUTARY_IDS[river_id]
        geometry = simplify(unary_union(lines), 0.009)
        if mainstem:
            main_geometries.append(geometry)
        yield feature("river", name, geometry, "natural-earth-rivers",
                      river_type="mainstem" if mainstem else "tributary",
                      context="Generalized Mekong mainstem" if mainstem else "Generalized Mekong tributary centerline")

    for direction, name, latitude, country in (
        ("upstream", "Upstream reference · Lancang", 28.2, "CN"),
        ("downstream", "Downstream reference · Mekong Delta", 10.75, "VN"),
    ):
        cross_section = LineString([(90, latitude), (110, latitude)])
        intersections = unary_union(main_geometries).intersection(cross_section)
        points = [point for point in get_parts(intersections) if point.geom_type == "Point"]
        if not points:
            raise ValueError(f"Mainstem does not meet the {direction} reference latitude")
        point = set_precision(max(points, key=lambda coordinate: coordinate.x), 0.00001)
        yield feature("direction", name, point, "natural-earth-rivers", country_code=country,
                      direction=direction, context="Reference point on the generalized mainstem")

    # Sub_Name is a drainage name in this input. The linework is a network
    # within that drainage rather than a single officially named river.
    networks = defaultdict(list)
    for item in records(cache, "gms-rivers"):
        record = item.record
        if record["Maj_Bas"] == 24 and record["Strahler"] >= 2:
            networks[record["Sub_Name"]].extend(get_parts(shape(item.shape.__geo_interface__)))
    for name, lines in sorted(networks.items()):
        geometry = simplify(linemerge(lines), 0.009)
        yield feature("river", f"{name} sub-basin", geometry, "gms-rivers", river_type="network",
                      context="Sub-basin waterways, Strahler order 2 or higher")


def build(cache):
    matching = [item for item in records(cache, "basin") if item.record["NAME"] == "Mekong"]
    if len(matching) != 1:
        raise ValueError("Expected one published Mekong basin outline")
    basin = polygon(matching[0], 0.024)
    focus = box(*basin.bounds).buffer(1)
    features = [
        feature("basin", "Mekong River basin", basin, "basin", context="Generalized drainage basin outline"),
        *administrative_features(cache, focus),
        *waterways_and_direction(cache),
    ]
    return {
        "type": "FeatureCollection",
        "bbox": tuple(round(number, 5) for number in basin.bounds),
        "sources": SOURCES,
        "features": features,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-dir", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("docs/data/map-boundaries.json"))
    args = parser.parse_args()
    args.cache_dir.mkdir(parents=True, exist_ok=True)
    result = build(args.cache_dir)
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {len(result['features'])} features to {args.output}")


if __name__ == "__main__":
    main()
