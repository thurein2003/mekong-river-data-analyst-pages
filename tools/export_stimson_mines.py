"""Extract published Stimson point records inside the generalized Mekong basin polygon."""
import argparse
import csv
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

COUNTRIES = {"Myanmar": "MM", "Laos": "LA", "Cambodia": "KH",
             "Thailand": "TH", "China": "CN", "Vietnam": "VN"}
SOURCE_URL = ("https://docs.google.com/spreadsheets/d/"
              "1bfGeMKv3piuMtmnJJq_XW3cBwVwtYISSjX1o4jqRLZE/edit#gid=1355866538")
ATTRIBUTION = "Stimson Center dashboard terms permit attributed reuse"


def in_ring(x, y, ring):
    """Horizontal ray test for a linear ring."""
    inside = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > y) != (y2 > y) and x < x1 + (y-y1)*(x2-x1)/(y2-y1):
            inside = not inside
    return inside


def in_basin(x, y, geometry):
    polygons = geometry["coordinates"]
    if geometry["type"] == "Polygon":
        polygons = [polygons]
    return any(in_ring(x, y, outer) and not any(in_ring(x, y, ring) for ring in holes)
               for outer, *holes in polygons)


def imported(source, boundary, retrieved):
    boundaries = json.loads(boundary.read_text(encoding="utf-8"))
    basin = next(f["geometry"] for f in boundaries["features"] if f["properties"]["layer"] == "basin")
    features = []
    exceptions = Counter()
    coordinates = set()
    with source.open(newline="", encoding="utf-8-sig") as file:
        for row, record in enumerate(csv.DictReader(file), start=2):
            if record["Basin"] != "Mekong":
                continue
            lat, lon = (float(record[key]) for key in ("Latitude", "Longitude"))
            if not in_basin(lon, lat, basin):
                exceptions[record["Country"]] += 1
                continue
            if (lat, lon) in coordinates:
                raise ValueError(f"Duplicate Stimson coordinate at spreadsheet row {row}")
            coordinates.add((lat, lon))
            country = COUNTRIES[record["Country"]]
            uid = hashlib.sha256(f"{country}/{lat}/{lon}".encode()).hexdigest()[:12]
            metal = record["Metal"]
            area = record["Sub-Basin"]
            method = record["Method"]
            name = (f"{metal.capitalize()} mining site" if metal else "Mining site")
            provenance = record["Source"] or "Stimson Center"
            date_field = record["Last Updated"].split(" ")[0]
            source_update = date_field if re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_field) else ""
            description = f"Source-mapped mining footprint. Source method: {method}."
            if not metal:
                description += " The source leaves the mineral unspecified."
            properties = {
                "id": f"stimson-mine-{uid}",
                "name": f"{name} · {area}" if area else name,
                "local_name": "",
                "category": "mine",
                "subtype": metal,
                "country": country,
                "province": record["Province"],
                "township": "",
                "coordinate_accuracy": "Source-mapped footprint point; accuracy unspecified",
                "river": area,
                "watershed": "Mekong",
                "operational_status": "",
                "reported_date": record["Year"],
                "description": description,
                "environmental_findings": "",
                "source_url": f"{SOURCE_URL}&range=A{row}:K{row}",
                "source_locator": f"Source worksheet row {row}. Year field only; geographic label from Sub-Basin, without a verified receiving channel. Original credit: {provenance}.",
                "evidence_status": "Satellite interpretation or source-cited site",
                "photo_url": "",
                "photographer": "",
                "photo_license": "",
                "photo_license_url": "",
                "last_updated": source_update or retrieved,
                "source_license": ATTRIBUTION,
                "source_id": "stimson-mining",
            }
            features.append({"type": "Feature", "id": properties["id"], "geometry": {
                "type": "Point", "coordinates": [lon, lat]}, "properties": properties})
    return features, exceptions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("boundaries", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--retrieved", required=True, help="Date the source was checked, YYYY-MM-DD")
    args = parser.parse_args()
    features, exceptions = imported(args.source, args.boundaries, args.retrieved)
    args.output.write_text(json.dumps({"type": "FeatureCollection", "features": features},
                                     ensure_ascii=False, separators=(",", ":"))+"\n", encoding="utf-8")
    print(f"Retained {len(features)} points. Source Mekong points outside generalized polygon: {dict(exceptions)}.")
    print(dict(Counter((f["properties"]["country"], f["properties"]["subtype"]) for f in features)))


if __name__ == "__main__":
    main()
