#!/usr/bin/env python3
"""Export the Mekong BasinATLAS v1 level-6 group. Requires pyshp and Shapely 2."""

import argparse
import json
from pathlib import Path

import shapefile
from shapely import get_parts, make_valid, set_precision, union_all
from shapely.geometry import mapping, shape

from export_map_boundaries import round_coordinates


OUT = Path(__file__).resolve().parents[1] / "docs" / "data" / "mekong-watersheds.geojson"
MEKONG = 4060017020
FIELDS = ["HYBAS_ID", "NEXT_DOWN", "MAIN_BAS", "SUB_AREA", "UP_AREA", "PFAF_ID", "ENDO", "COAST"]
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


def export(shapefile_path):
    with shapefile.Reader(str(shapefile_path)) as reader:
        records = sorted(
            (item for item in reader.iterShapeRecords(fields=FIELDS) if item.record.MAIN_BAS == MEKONG),
            key=lambda item: item.record.HYBAS_ID,
        )
    ids = {row.record.HYBAS_ID for row in records}
    if MEKONG not in ids or len(ids) != len(records):
        raise ValueError("Expected unique level-6 IDs including the Mekong outlet")

    features, polygons = [], []
    for item in records:
        properties = item.record.as_dict()
        geometry = polygon(item.shape)
        downstream = properties["NEXT_DOWN"]
        if geometry.is_empty or not geometry.is_valid or (downstream and downstream not in ids):
            raise ValueError(f"Invalid Mekong sub-basin or route {properties['HYBAS_ID']}")
        polygons.append(geometry)
        features.append({
            "type": "Feature",
            "id": properties["HYBAS_ID"],
            "properties": {**properties, "map_label_point": list(geometry.representative_point().coords[0]), "source_url": SOURCE},
            "geometry": simplified_json(geometry),
        })

    watershed = {
        "type": "FeatureCollection",
        "name": "Mekong BasinATLAS level 6",
        "level": 6,
        "main_basin_id": MEKONG,
        "citation": CITATION,
        "source_url": SOURCE,
        "license": "CC BY 4.0",
        "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "modifications": "Selected the Mekong MAIN_BAS group and snapped geographic coordinates to 0.00001°.",
        "outline": simplified_json(union_all(polygons)),
        "features": features,
    }
    OUT.write_text(json.dumps(watershed, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(features)} level-6 sub-basins from BasinATLAS main drainage {MEKONG}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("shapefile", type=Path, help="Path to BasinATLAS_v10_lev06.shp and its DBF/SHX companions")
    export(parser.parse_args().shapefile)
