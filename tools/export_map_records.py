"""Build public map indexes from a verified release and its public CSV projections."""

import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re
from zipfile import ZipFile

from export_public import checked_rows, csv_file, public_link

DATA_DIRECTORY = Path(__file__).resolve().parents[1] / "docs" / "data"
POINT_PRECISIONS = {"coordinates_reported", "named_station"}
# These points locate the places named in the reports, with event position unknown.
REPORTED_AREAS = {
    "th-nk-2026-11-24": {
        "siteId": "th-hat-kham",
        "lat": 17.90255,
        "lon": 102.82109,
        "scope": "GeoNames administrative reference for Hat Kham subdistrict. Exact observation point unavailable.",
        "url": "https://www.geonames.org/12645886/hat-kham.html",
        "summary": "Fisheries staff described a juvenile Pla Khae with fin erosion and a hole.",
    },
    "cn-jinghong-2014-mortality": {
        "siteId": "cn-jinghong-reach",
        "lat": 22.01479,
        "lon": 100.79843,
        "scope": "GeoNames reference for Jinghong city. The source reports the Lancang reach without an exact observation point.",
        "url": "https://www.geonames.org/1785710/yunjinghong.html",
        "summary": "Fish mortality reported along the Jinghong reach of the Lancang.",
    },
}


def public_release_table(directory, release, name):
    entry = release["files"][name]
    file = directory / entry["file"]
    if sha256(file.read_bytes()).hexdigest() != entry["sha256"]:
        raise ValueError(f"Unverified public file {entry['file']}")
    rows = csv_file(file)
    if len(rows) != entry["rows"] or any(row["dataset_version"] != release["version"] for row in rows):
        raise ValueError(f"Inconsistent public release data in {entry['file']}")
    return rows


def checked_coordinates(row):
    lat, lon = float(row["latitude"]), float(row["longitude"])
    if not (4 <= lat <= 36 and 88 <= lon <= 118):
        raise ValueError(f"Unexpected regional coordinates for {row.get('site_id') or row['voucher']}")
    return lat, lon


def describe_type(value):
    return value.replace("_", " ").capitalize()


def sample_rank(row):
    family = (row["matrix"], row["analyte_normalized"])
    return (
        row["sample_date"] or row["sampling_end_date"] or row["sampling_start_date"],
        family == ("surface_water", "arsenic"),
        family == ("surface_water", "water_temperature"),
        row["release_record_id"],
    )


def station(site, samples):
    row = max(samples, key=sample_rank)
    location_url = public_link(site["coordinates_source_url"] or site["source_url"])
    source_url = public_link(row["primary_source_url"] or row["source_url"])
    scope = site["coordinates_scope"]
    exact = site["geographic_precision"] in POINT_PRECISIONS and all(
        (site["latitude"], site["longitude"], location_url)
    )
    if exact and site["geographic_precision"] == "named_station" and not site["coordinates_source_url"]:
        raise ValueError(f"Station position requires an explicit coordinate source for {site['site_id']}")
    lat, lon = checked_coordinates(site) if exact else (None, None)
    if exact:
        if scope:
            # When the coordinate source is limited to a survey round, preserve
            # the separation between the mapped registry and earlier readings.
            if row["primary_source_url"] != location_url:
                scope += ". The displayed measurement is a separate, station-linked record."
            page = re.search(r"\bPDF p\. (\d+)\b", scope)
            if page and "#" not in location_url:
                location_url = f"{location_url}#page={page[1]}"
        else:
            scope = f"Published sampling-station location. {site['source_locator']}"
    else:
        location_url, scope = "", "Source-cited point coordinates unavailable."
    result = f"{row['result_as_reported']} {row['unit_as_reported'] or row['unit_normalized']}".strip()
    return {
        "id": site["site_id"],
        "kind": "station",
        "country": row["location_country_code"],
        "lat": lat,
        "lon": lon,
        "name": row["site_name"],
        "nameAsReported": site["site_name_as_reported"],
        "province": site["province_normalized"] or site["province_as_reported"],
        "river": row["river_name"],
        "stationCode": site["station_code_as_reported"],
        "date": row["sample_date"],
        "startDate": row["sampling_start_date"],
        "endDate": row["sampling_end_date"],
        "datePrecision": row["date_precision"],
        "evidence": row["evidence_status"],
        "recordGrain": row["record_grain"],
        "matrix": row["matrix"],
        "analyte": row["analyte_normalized"],
        "sampleId": row["sample_id"],
        "siteId": row["site_id"],
        "qualifier": row["qualifier"],
        "summary": f"{describe_type(row['analyte_normalized'])} · {result} · {describe_type(row['matrix'])}",
        "sourceUrl": source_url,
        "sourceLocator": row["primary_source_locator"] or row["source_locator"],
        "locationSourceUrl": location_url,
        "locationPrecision": row["location_precision"],
        "coordinateType": "station-point" if exact else "unpositioned",
        "coordinateScope": scope,
        "recordId": row["release_record_id"],
        "recordCount": len(samples),
        "reuseAttribution": row["reuse_attribution"],
    }


def fish(site, row):
    area = REPORTED_AREAS.get(row["event_id"], {})
    if area and (area["siteId"] != row["site_id"] or row["evidence_status"] != "Documented fish observation"):
        raise ValueError(f"Reported-area cross-reference changed for {row['event_id']}")
    return {
        "id": row["event_id"],
        "kind": "fish",
        "country": row["location_country_code"],
        "lat": area.get("lat"),
        "lon": area.get("lon"),
        "name": row["site_name"],
        "nameAsReported": site["site_name_as_reported"],
        "province": site["province_normalized"] or site["province_as_reported"],
        "river": row["river_name"],
        "date": row["observation_date"],
        "startDate": row["observation_start_date"],
        "endDate": row["observation_end_date"],
        "datePrecision": row["date_precision"],
        "publicationDate": row["publication_date"],
        "evidence": row["evidence_status"],
        "recordGrain": row["record_grain"],
        "eventType": row["event_type"],
        "siteId": row["site_id"],
        "summary": area.get("summary", describe_type(row["event_type"])),
        "sourceUrl": public_link(row["source_url"]),
        "sourceLocator": row["source_locator"],
        "locationSourceUrl": area.get("url", ""),
        "locationPrecision": row["location_precision"],
        "coordinateType": "reported-area" if area else "unpositioned",
        "coordinateScope": area.get("scope", "Source-cited point coordinates unavailable."),
        "recordId": row["release_record_id"],
        "recordCount": 1,
    }


def specimen(row):
    lat, lon = checked_coordinates(row)
    return {
        "id": row["voucher"],
        "kind": "specimen",
        "country": row["country_code"],
        "lat": lat,
        "lon": lon,
        "name": row["site"],
        "date": row["collection_date"],
        "evidence": "Published museum voucher",
        "recordGrain": "voucher_location",
        "summary": f"{row['species']} · {row['voucher']}",
        "sourceUrl": public_link(row["source_url"]),
        "sourceLocator": row["source_locator"],
        "locationSourceUrl": public_link(row["source_url"]),
        "locationPrecision": "coordinates_reported",
        "coordinateType": "specimen-point",
        "coordinateScope": f"Voucher collection locality · {row['coordinates_as_reported']}",
        "recordId": row["voucher"],
        "recordCount": 1,
    }


def export(archive, directory):
    release = json.loads((directory / "release.json").read_text(encoding="utf-8"))
    pointer = json.loads((archive.parent / "manifest.json").read_text(encoding="utf-8"))
    if sha256(archive.read_bytes()).hexdigest() != pointer["archive_sha256"]:
        raise ValueError("Redistribution archive checksum failed")
    with ZipFile(archive) as bundle:
        manifest = json.loads(bundle.read("manifest.json"))
        if (manifest["edition"] != "Redistribution edition" or manifest["version"] != release["version"]
                or manifest["tables"] != pointer["tables"]):
            raise ValueError("Supply the matching validated redistribution edition")
        sites = {row["site_id"]: row for row in checked_rows(bundle, manifest, "sites")}

    stations = defaultdict(list)
    for row in public_release_table(directory, release, "water"):
        stations[row["site_id"]].append(row)
    records = [station(sites[site_id], samples) for site_id, samples in sorted(stations.items())]
    records.extend(fish(sites[row["site_id"]], row) for row in public_release_table(directory, release, "fish"))
    records.extend(specimen(row) for row in csv_file(directory / "documentary-localities.csv"))
    if len({row["id"] for row in records}) != len(records) or any(not row["sourceUrl"] for row in records):
        raise ValueError("Invalid map citation or duplicate map record")
    result = {
        "version": release["version"],
        "attribution": {
            "reportedAreas": {
                "name": "GeoNames",
                "url": "https://www.geonames.org/about.html",
                "license": "CC BY 4.0",
                "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
            }
        },
        "records": records,
    }
    (directory / "map-records.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Validated redistribution-edition release ZIP")
    parser.add_argument("--data-dir", type=Path, default=DATA_DIRECTORY)
    args = parser.parse_args()
    export(args.archive, args.data_dir)
