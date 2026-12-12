"""Check Loricariidae exports and existing public release checksums."""

import argparse
import csv
import json
from collections import Counter
from datetime import date
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def read_csv(path):
    with path.open(encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream)
        rows = list(reader)
        if not reader.fieldnames or len(reader.fieldnames) != len(set(reader.fieldnames)):
            raise ValueError(f"Invalid columns: {path}")
        if any(None in row or None in row.values() for row in rows):
            raise ValueError(f"Invalid row width: {path}")
        return rows


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate(data):
    manifest = load_json(data / "loricariid-release.json")
    version = manifest["version"]
    checked = date.fromisoformat(manifest["checked_date"])
    tables = {}
    for filename, file in manifest["files"].items():
        path = data / filename
        require(sha256(path.read_bytes()).hexdigest() == file["sha256"], f"Checksum: {path}")
        if path.suffix == ".csv":
            rows = read_csv(path)
            tables[filename] = rows
            require(len(rows) == file["rows"], f"Row count: {path}")
            key = next(key for key in ("id", "taxon_id", "release_source_id") if key in rows[0])
            require(len({row[key] for row in rows}) == len(rows), f"Duplicate ID: {path}")
            for row in rows:
                require(row.get("release_version", row.get("dataset_version")) == version, f"Version: {path}")
                url = urlsplit(row["source_url"])
                require(url.scheme == "https" and url.hostname and not url.username, f"Source URL: {path}")
    rows = tables["loricariid-occurrences.csv"]
    taxon_ids = {row["taxon_id"] for row in tables["loricariid-taxa.csv"]}
    sources = {row["release_source_id"].split(":", 1)[1] for row in tables["loricariid-sources.csv"]}
    specimen_keys = set()
    positions = {}
    for row in rows:
        ident = row["id"]
        require(row["source_id"] in sources and row["taxon_id"] in taxon_ids and row["source_locator"], f"Unresolved provenance: {ident}")
        for key in ("observed_from", "observed_to", "published_date"):
            value = row[key]
            if value:
                require(len(value) in (4, 7, 10), f"Date precision: {ident}")
                expanded = value + {4: "-01-01", 7: "-01", 10: ""}[len(value)]
                require(date.fromisoformat(expanded) <= checked, f"Future date: {ident}")
        require(row["observed_from"] <= row["observed_to"], f"Reversed interval: {ident}")
        require(bool(row["lat"]) == bool(row["lon"]), f"Incomplete coordinates: {ident}")
        if row["lat"]:
            lon, lat = float(row["lon"]), float(row["lat"])
            require(-180 <= lon <= 180 and -90 <= lat <= 90, f"Coordinates out of range: {ident}")
            positions[ident] = [lon, lat]
        if row["dataset_key"]:
            key = (row["dataset_key"], row["specimen_id"])
            require(key not in specimen_keys and row["license"] in {"CC BY 4.0", "CC0 1.0"} and
                    row["license_url"] and row["source_credit"], f"Specimen deduplication or reuse: {ident}")
            specimen_keys.add(key)
        for key in ("individual_count", "survey_total"):
            if row[key]:
                require(row[key].isdigit(), f"Non-integer fish count: {ident}")
        if row["survey_total"] and row["individual_count"]:
            require(int(row["individual_count"]) <= int(row["survey_total"]), f"Invalid denominator: {ident}")
        require(row["basin_scope"] in {"mekong", "native_range", "context"}, f"Basin scope: {ident}")
    geo = load_json(data / "loricariid-occurrences.geojson")
    require(len(geo["features"]) == manifest["georeferenced"] == len(positions), "Geographic row count")
    require({f["id"]: f["geometry"]["coordinates"] for f in geo["features"]} == positions, "Map and CSV disagree")
    require(Counter(row["basin_scope"] for row in rows) == manifest["occurrences_by_scope"], "Basin totals")
    require(Counter(row["country"] for row in rows) == manifest["occurrences_by_country"], "Country totals")
    for row in tables["loricariid-evidence.csv"]:
        require(row["source_id"] in sources and row["source_locator"], f"Evidence provenance: {row['id']}")
        if row["unit"] == "frequency class":
            require(row["value"] in {"+", "++", "+++"}, f"Frequency class: {row['id']}")
        if row["unit"] == "fish":
            require(row["value"].isdigit(), f"Fish sample count: {row['id']}")
    for row in tables["loricariid-media.csv"]:
        require(row["id"] in sources and row["access_date"] and row["media_reuse"], f"Media metadata: {row['id']}")
        if row["access_status"] == "Access limited":
            require(not row["original_summary"] and not row["publication_date"], f"Unsupported media details: {row['id']}")
    for release_file in ("release.json", "species-release.json", "atlas-release.json"):
        for filename, entry in load_json(data / release_file)["files"].items():
            path = data / entry.get("file", filename)
            require(sha256(path.read_bytes()).hexdigest() == entry["sha256"], f"Prior release checksum: {path}")
    print(f"Loricariidae v{version}: {len(rows)} occurrence rows, {len(positions)} positions; "
          f"{len(tables['loricariid-evidence.csv'])} findings, {len(tables['loricariid-media.csv'])} media rows.")
    print("Validation passed for provenance, UTF-8, IDs, counts, units, coordinates, and all four release manifests.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", default=Path("docs/data"), type=Path)
    validate(parser.parse_args().data)
