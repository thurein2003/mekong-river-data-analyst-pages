#!/usr/bin/env python3
"""Export Mekong BasinATLAS v1 level 6 or 8. Requires pyshp and Shapely 2."""

import argparse
import json
from pathlib import Path

import shapefile
from shapely import get_parts, make_valid, set_precision, union_all
from shapely.geometry import mapping, shape

from export_map_boundaries import round_coordinates


DATA = Path(__file__).resolve().parents[1] / "docs" / "data"
FILES = {6: "mekong-watersheds.geojson", 8: "mekong-watersheds-level8.geojson"}
MEKONG = {6: 4060017020, 8: 4080017020}
FIELDS = [
    "HYBAS_ID", "NEXT_DOWN", "MAIN_BAS", "SUB_AREA", "UP_AREA", "PFAF_ID", "ENDO", "COAST",
    "ele_mt_sav", "slp_dg_sav", "pre_mm_syr",
]
SOURCE = "https://doi.org/10.6084/m9.figshare.9890531"
CITATION = "Linke et al. (2019). Global hydro-environmental sub-basin and river reach characteristics at high spatial resolution. Scientific Data 6, 283. doi:10.1038/s41597-019-0300-6."


def polygon(source):
    geometry = make_valid(shape(source.__geo_interface__))
    parts = [part for part in get_parts(geometry) if part.geom_type == "Polygon"]
    return set_precision(union_all(parts), .00001)


def simplified_json(geometry):
    data = mapping(geometry)
    data["coordinates"] = round_coordinates(data["coordinates"])
    return data


def read_level(shapefile_path, level, basin_id):
    with shapefile.Reader(str(shapefile_path)) as reader:
        records = sorted(
            (reader.shapeRecord(record.oid, fields=FIELDS) for record in reader.iterRecords(fields=["MAIN_BAS"])
             if record.MAIN_BAS == basin_id),
            key=lambda item: item.record.HYBAS_ID,
        )
    ids = {row.record.HYBAS_ID for row in records}
    if basin_id not in ids or len(ids) != len(records) or any(str(key)[1:3] != f"{level:02}" for key in ids):
        raise ValueError(f"Expected unique level-{level} IDs including the Mekong outlet")
    return records, ids


def export(shapefile_path, level):
    basin_id = MEKONG[level]
    records, ids = read_level(shapefile_path, level, basin_id)
    parents = {}
    if level == 8:
        overview = json.loads((DATA / FILES[6]).read_text(encoding="utf-8"))
        parents = {feature["properties"]["PFAF_ID"]: feature["id"] for feature in overview["features"]}

    features, polygons = [], []
    for item in records:
        properties = item.record.as_dict()
        geometry = polygon(item.shape)
        downstream = properties["NEXT_DOWN"]
        if geometry.is_empty or not geometry.is_valid or (downstream and downstream not in ids):
            raise ValueError(f"Invalid Mekong sub-basin or route {properties['HYBAS_ID']}")
        if level == 8:
            prefix = properties["PFAF_ID"] // 100
            properties["parent_level6_id"] = parents[prefix]
        polygons.append(geometry)
        features.append({
            "type": "Feature",
            "id": properties["HYBAS_ID"],
            "properties": {**properties, "map_label_point": list(geometry.representative_point().coords[0]), "source_url": SOURCE},
            "geometry": simplified_json(geometry),
        })

    watershed = {
        "type": "FeatureCollection",
        "name": f"Mekong BasinATLAS level {level}",
        "level": level,
        "main_basin_id": basin_id,
        "citation": CITATION,
        "source_url": SOURCE,
        "license": "CC BY 4.0",
        "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "modifications": "Selected the Mekong MAIN_BAS group and snapped geographic coordinates to 0.00001°.",
        "outline": simplified_json(union_all(polygons)),
        "features": features,
    }
    (DATA / FILES[level]).write_text(json.dumps(watershed, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(features)} level-{level} sub-basins from BasinATLAS main drainage {basin_id}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("shapefile", type=Path, help="Path to the matching BasinATLAS SHP, DBF and SHX files")
    parser.add_argument("--level", type=int, choices=FILES, default=6)
    args = parser.parse_args()
    export(args.shapefile, args.level)
