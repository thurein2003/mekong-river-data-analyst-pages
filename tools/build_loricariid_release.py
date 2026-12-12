"""Project a reviewed and provenance-preserving armored catfish public release."""

import argparse
import csv
import json
import re
from collections import Counter
from datetime import date
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit

from shapely.geometry import Point, shape

RELEASE = "1.0.0"
MATCH = {
    "Hypostomus plecostomus": ("hypostomus-plecostomus", {"GF", "GY", "SR"}, None),
    "Pterygoplichthys pardalis": (
        "pterygoplichthys-pardalis", {"BR", "PE"},
        r"amaz[oô]|solim[oõ]|catal[aã]o|rio negro|purus|iquitos|ucayali|nanay|pacaya|samiria|"
        r"tapaj[oó]s|mara[nñ][oó]n|pucallpa|manacapuru|juru[aá]|ampiyacu|shangay|"
        r"pucaurquillo|madre de dios",
    ),
    "Pterygoplichthys disjunctivus": (
        "pterygoplichthys-disjunctivus", {"BO", "BR"},
        r"madeira|jamari|mamor[eé]|ibare|guapor[eé]|madre de dios|it[eé]nez|b[eé]ni|marmor[eé]",
    ),
}
ASIA = {"CN", "MM", "TH", "LA", "KH", "VN", "MY", "PH", "ID"}
REJECT_ISSUES = {"ZERO_COORDINATE", "COORDINATE_INVALID", "COORDINATE_OUT_OF_RANGE",
                 "COUNTRY_COORDINATE_MISMATCH", "CONTINENT_COUNTRY_MISMATCH"}
OCC_FIELDS = (
    "id taxon_id scientific_name source_identification country locality basin basin_scope origin evidence_type sampling_method "
    "evidence_status observed_from observed_to published_date date_precision date_as_reported lat lon "
    "coordinate_precision coordinate_uncertainty_m individual_count survey_total source_id source_url "
    "source_locator source_credit license license_url dataset_key specimen_id original_record_url notes missing_data_reason release_version"
).split()
URL_FIELDS = {"source_url", "image_source", "source_license_url", "original_record_url"}
YEAR = re.compile(r"\d{4}(?:-\d{2}(?:-\d{2})?)?$")


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def clean_dates(value):
    raw = value.split("/", 1)
    return (raw[0], raw[-1], {4: "year", 7: "month", 10: "day"}[len(raw[0])]) if all(YEAR.fullmatch(x) for x in raw) else ("", "", "")


def gbif_rows(cache, basin, access_date):
    records, stats = [], Counter()
    seen, vouchers = set(), set()
    files = sorted(cache.glob("*-??.json"))
    if not files:
        raise ValueError("The GBIF query cache is empty")
    for path in files:
        name, code = path.stem.rsplit("-", 1)
        taxon = name.replace("_", " ")
        if taxon not in MATCH:
            continue
        id_, native_countries, expression = MATCH[taxon]
        country = code
        if country not in native_countries | ASIA:
            continue
        content = load(path)
        if content["count"] != len(content["results"]):
            raise ValueError(f"Incomplete GBIF query {path.name}: {content['count']}")
        for row in sorted(content["results"], key=lambda item: item["key"]):
            stats["reviewed_gbif_rows"] += 1
            license_url = row.get("license", "")
            if "/licenses/by/4.0/" not in license_url and "/publicdomain/zero/1.0/" not in license_url:
                stats["excluded_reuse"] += 1
                continue
            lat, lon = row.get("decimalLatitude"), row.get("decimalLongitude")
            if lat is None or lon is None or REJECT_ISSUES.intersection(row.get("issues", [])):
                stats["excluded_geography"] += 1
                continue
            identity = row.get("species", "")
            if identity != taxon or row.get("basisOfRecord") != "PRESERVED_SPECIMEN":
                stats["excluded_taxon"] += 1
                continue
            place = row.get("locality") or row.get("verbatimLocality") or row.get("waterBody") or ""
            accession = row.get("datasetKey") == "d8cd16ba-bb74-4420-821e-083f2bac17c2"
            remarks = row.get("occurrenceRemarks") or ""
            if accession and not re.search(r"\bvoucher\b.*\b(?:COX1|COI|ND6)\b", remarks, re.I):
                stats["excluded_accession_without_voucher_context"] += 1
                continue
            geography = " ".join(filter(None, [place, row.get("waterBody"), row.get("higherGeography"), row.get("stateProvince")]))
            if country in native_countries and (expression is None or re.search(expression, geography, re.I)):
                matched_basin = {"hypostomus-plecostomus": "Guianan coastal drainages", "pterygoplichthys-pardalis": "Amazon",
                                 "pterygoplichthys-disjunctivus": "Madeira"}[id_]
                scope, origin = "native_range", "native"
            elif country in ASIA:
                scope = "mekong" if basin.covers(Point(lon, lat)) else "context"
                origin = "non-native"
                matched_basin = "Mekong (polygon screen)" if scope == "mekong" else row.get("waterBody") or ""
                if country == "VN" and "serepok" in geography.lower():
                    scope, matched_basin = "mekong", "Srepok (Mekong tributary)"
                if country == "TH" and "Mae Klong" in geography:
                    matched_basin = "Mae Klong"
                if country == "PH" and "Laguna de Bay" in geography:
                    matched_basin = "Laguna de Bay"
            else:
                stats["excluded_range_scope"] += 1
                continue
            specimen = row.get("occurrenceID") or row.get("catalogNumber") or str(row["key"])
            key = (row["datasetKey"], specimen)
            if key in seen:
                stats["excluded_duplicate_source_record"] += 1
                continue
            seen.add(key)
            voucher = (row["datasetKey"], row.get("catalogNumber"), country, lat, lon, row.get("eventDate"))
            if row.get("catalogNumber") and voucher in vouchers:
                stats["excluded_repeat_voucher"] += 1
                continue
            if row.get("catalogNumber"):
                vouchers.add(voucher)
            observed, end, precision = clean_dates(row.get("eventDate") or "")
            notes = "Mitochondrial voucher assignment; additional genetic or morphological evidence is needed to evaluate hybrids." if accession else "Identification follows the contributing collection."
            if matched_basin == "Mekong (polygon screen)":
                notes += " Coordinate inside the project Mekong boundary; exact channel affiliation may differ."
            if not place:
                notes += " Publisher locality text is unavailable; coordinate precision is as supplied."
            links = row.get("references") or ""
            records.append(dict(
                id=f"gbif-{row['key']}", taxon_id=id_, scientific_name=identity, source_identification=row.get("verbatimScientificName") or row.get("scientificName"),
                country=country, locality=place, basin=matched_basin, basin_scope=scope, origin=origin,
                evidence_type="sequence_voucher" if accession else "specimen", evidence_status="Published specimen record",
                sampling_method="Mitochondrial marker sequence from cited voucher" if accession else "",
                observed_from=observed, observed_to=end, date_precision="interval" if observed != end else precision, date_as_reported=row.get("eventDate") or "",
                lat=lat, lon=lon, coordinate_precision="Publisher coordinates; uncertainty as supplied",
                coordinate_uncertainty_m=row.get("coordinateUncertaintyInMeters", ""), individual_count=row.get("individualCount", ""),
                source_id="gbif-insdc" if accession else "gbif-occurrence", source_url=f"https://www.gbif.org/occurrence/{row['key']}",
                source_locator=f"GBIF {row['key']}; {row.get('institutionCode') or 'publisher'} {row.get('catalogNumber') or specimen}; accessed {access_date}",
                source_credit=row.get("recordedBy") or row.get("institutionCode") or "Contributing collection (see GBIF record)",
                specimen_id=specimen, dataset_key=row["datasetKey"], original_record_url=links if links.startswith("https://") else "",
                license="CC0 1.0" if "/publicdomain/zero" in license_url else "CC BY 4.0",
                license_url=license_url.replace("http://", "https://", 1), notes=notes,
            ))
    return records, dict(stats)


def write_csv(destination, filename, rows, fields=None):
    if not rows:
        raise ValueError(f"No source rows in {filename}")
    fieldnames = fields or list(dict.fromkeys([key for row in rows for key in row] + ["release_version"]))
    key = "id" if "id" in fieldnames else "taxon_id" if "taxon_id" in fieldnames else "release_source_id"
    identifiers = [row[key] for row in rows]
    if len(identifiers) != len(set(identifiers)):
        raise ValueError(f"Duplicate identifiers in {filename}")
    with (destination / filename).open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames, lineterminator="\n")
        writer.writeheader()
        for row in rows:
            for field in URL_FIELDS.intersection(row):
                if row[field] and (urlsplit(row[field]).scheme != "https" or not urlsplit(row[field]).hostname):
                    raise ValueError(f"Invalid source URL in {filename}: {field}")
            item = {**row, "release_version": RELEASE} if "release_version" in fieldnames else row
            writer.writerow(item)
    return {"rows": len(rows), "sha256": sha256((destination / filename).read_bytes()).hexdigest()}


def build(args):
    revision = date.fromisoformat(args.date).isoformat()
    curated = load(args.review)
    collection = load(args.output / "map-boundaries.json")
    basin = shape(next(feature["geometry"] for feature in collection["features"] if feature["properties"]["layer"] == "basin"))
    downloaded, audit = gbif_rows(args.cache, basin, revision)
    occurrences = sorted([*curated["occurrences"], *downloaded], key=lambda row: (row["country"], row.get("observed_from") or "", row["id"]))
    taxon_ids = {row["taxon_id"] for row in curated["taxa"]}
    source_ids = {row["release_source_id"].split(":", 1)[1] for row in curated["sources"]}
    for record in occurrences:
        missing = []
        for field, reason in [
            ("observed_from", "observation date unavailable"),
            ("lat", "exact coordinates unavailable"),
            ("individual_count", "individual count unavailable"),
            ("survey_total", "survey denominator unavailable"),
            ("sampling_method", "collection method unavailable"),
        ]:
            if record.get(field) in ("", None):
                missing.append(reason)
        record["missing_data_reason"] = " | ".join(missing)
        if record["taxon_id"] not in taxon_ids or record["source_id"] not in source_ids:
            raise ValueError(f"Unresolved source/taxon join: {record['id']}")
        for field in ["observed_from", "observed_to", "published_date"]:
            value = record.get(field, "")
            if value and (not YEAR.fullmatch(value) or value[:4] > revision[:4]):
                raise ValueError(f"Invalid date in {record['id']}")
        if record.get("observed_to", "") and record.get("observed_from", "") > record["observed_to"]:
            raise ValueError(f"Reversed observation interval: {record['id']}")
    files = {
        "loricariid-occurrences.csv": write_csv(args.output, "loricariid-occurrences.csv", occurrences, OCC_FIELDS),
        **{f"loricariid-{key}.csv": write_csv(args.output, f"loricariid-{key}.csv", curated[key])
           for key in ("taxa", "evidence", "media", "catalog-evidence")},
        "loricariid-sources.csv": write_csv(args.output, "loricariid-sources.csv", curated["sources"], list(curated["sources"][0])),
    }
    mapped = [row for row in occurrences if row.get("lat") is not None and row.get("lon") is not None]
    geojson = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "id": row["id"], "geometry": {"type": "Point", "coordinates": [row["lon"], row["lat"]]},
         "properties": {key: value for key, value in {**row, "release_version": RELEASE}.items() if key not in {"lat", "lon"}}}
        for row in mapped
    ]}
    filename = "loricariid-occurrences.geojson"
    (args.output / filename).write_text(json.dumps(geojson, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    files[filename] = {"rows": len(mapped), "sha256": sha256((args.output / filename).read_bytes()).hexdigest()}
    manifest = {"version": RELEASE, "checked_date": revision, "files": files,
                "occurrences_by_country": Counter(row["country"] for row in occurrences),
                "occurrences_by_scope": Counter(row["basin_scope"] for row in occurrences),
                "georeferenced": len(mapped), "gbif_screen": audit}
    (args.output / "loricariid-release.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest, ensure_ascii=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--date", required=True)
    parser.add_argument("--review", default=Path("tools/loricariid-review.json"), type=Path)
    parser.add_argument("--output", default=Path("docs/data"), type=Path)
    build(parser.parse_args())
