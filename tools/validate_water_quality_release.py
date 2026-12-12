"""Validate the Water Quality supplement and its joins to the published website."""

import argparse
import csv
import json
from collections import Counter
from decimal import Decimal
from datetime import date
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit

from shapely.geometry import shape


def require(condition, message):
    if not condition:
        raise ValueError(message)


def document(path):
    return json.loads(path.read_text(encoding="utf-8"))


def rows(path):
    with path.open(encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream)
        batch = list(reader)
        require(len(reader.fieldnames) == len(set(reader.fieldnames)), f"Duplicate CSV headers {path}")
        require(all(None not in row and None not in row.values() for row in batch), f"Invalid CSV width {path}")
        return batch


def url_is_public(value):
    address = urlsplit(value)
    return address.scheme == "https" and address.hostname and not address.username


def validate(data):
    release = document(data / "water-release.json")
    files = release["files"]
    version = "water-extension-v" + release["version"]
    for filename, item in files.items():
        require(sha256((data / filename).read_bytes()).hexdigest() == item["sha256"], f"Checksum mismatch {filename}")
    features = document(data / "water-features.geojson")
    geography = rows(data / "water-features.csv")
    measurements = rows(data / "water-measurements.csv")
    hydrology = rows(data / "water-hydrology.csv")
    for filename, batch in [("water-features.geojson", features["features"]), ("water-features.csv", geography),
                            ("water-measurements.csv", measurements), ("water-hydrology.csv", hydrology)]:
        require(len(batch) == files[filename]["rows"], f"Row count {filename}")
    ids = {item["id"] for item in features["features"]}
    require(len(ids) == len(features["features"]) == len(geography) and ids == {row["id"] for row in geography},
            "Missing or duplicate geographic identity")
    old = {item["id"] for item in document(data / "atlas-features.geojson")["features"]}
    require(not old.intersection(ids), "Supplement ID overlaps the original atlas")
    stationery = {item["id"] for item in features["features"] if item["properties"]["category"] == "station"}
    require(sum(bool(item["geometry"]) for item in features["features"]) == release["located_features"], "Mappable feature count")
    g_rows = {row["id"]: row for row in geography}
    for item in features["features"]:
        key = item["id"]
        row = g_rows[key]
        p = item["properties"]
        require(p["source_locator"] and p["evidence_status"] and url_is_public(p["source_url"]), f"Feature provenance {key}")
        if item["geometry"]:
            geom = shape(item["geometry"])
            require(geom.is_valid and not geom.is_empty and -180 <= geom.bounds[0] <= geom.bounds[2] <= 180 and
                    -90 <= geom.bounds[1] <= geom.bounds[3] <= 90, f"Invalid geometry {key}")
            if geom.geom_type == "Point":
                match = (float(row["longitude"]), float(row["latitude"]))
                require(match == geom.coords[0][:2], f"Coordinate CSV disagreement {key}")
        if row["category"] == "industry":
            require(row["source_license"].startswith("CC BY-SA"), f"ODC reuse {key}")
    batch = [*measurements, *hydrology]
    require(len({row["release_record_id"] for row in batch}) == len(batch), "Duplicate measurement ID")
    for row in batch:
        key = row["release_record_id"]
        begin, end = map(date.fromisoformat, [row["sampling_start_date"], row["sampling_end_date"]])
        require(begin <= end <= date.fromisoformat(release["reviewed_on"]), f"Date window {key}")
        require(row["dataset_version"] == version and row["source_locator"] and url_is_public(row["source_url"]), f"Measurement source {key}")
        require(bool(row["unit_normalized"]), f"Unit missing {key}")
        if row["qualifier"] == "<":
            require(not row["value_numeric"] and Decimal(row["reporting_limit"]) > 0, f"Censored row {key}")
        else:
            require(row["qualifier"] == "=" and not row["reporting_limit"] and Decimal(row["value_numeric"]).is_finite(), f"Quantified row {key}")
    require(all(row["site_id"] in stationery for row in measurements), "Unknown measurement station")
    counts = Counter(row["source_id"] for row in measurements)
    require(counts == release["measurements_by_source"], "Measurement source total")
    office = [row for row in measurements if row["source_id"] == "office9-nov-2026"]
    require(len(office) == 12 and all(row["result_as_reported"] == "<0.01" and row["unit_normalized"] == "mg/L" and
            row["sampling_start_date"] == "2026-11-09" and row["sampling_end_date"] == "2026-11-12" and not row["sample_date"]
            for row in office), "Office 9 cross-check")
    rain_days = {row["sample_date"] for row in hydrology}
    require(len(rain_days) == len(hydrology) and all(
        row["analyte_normalized"] == "rainfall" and row["unit_normalized"] == "mm" and row["paired_site_id"] in stationery and
        Decimal(row["value_numeric"]) >= 0 for row in hydrology), "Rainfall grain and units")
    require(sum(row["source_id"] == "ird-s4" and row["sample_date"] in rain_days for row in measurements) ==
            release["same_day_candidate_pairs"], "Rainfall pairing total")
    print(f"Water supplement v{release['version']}: {len(ids)} location records, {release['located_features']} mapped")
    print(f"{len(measurements)} water measurements, {len(hydrology)} rainfall rows, {release['same_day_candidate_pairs']} same-day water and rain pairs")
    print("Validated checksums, UTF-8, IDs, source links, bounds, dates, units, censoring and cross-table joins.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("docs/data"))
    validate(parser.parse_args().data)
