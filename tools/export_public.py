"""Export the reviewed redistribution edition to linked public CSV files."""

import argparse
from collections import Counter, defaultdict
import csv
from hashlib import sha256
import io
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
from zipfile import ZipFile

COUNTRIES = ("MM", "TH", "CN", "LA", "KH", "VN")
DATE = re.compile(r"\d{4}-\d{2}-\d{2}\Z")
WATER_FIELDS = "release_record_id record_id site_id sample_id location_country_code matrix record_grain sample_date sampling_start_date sampling_end_date date_precision date_as_reported analyte_as_reported analyte_normalized result_as_reported qualifier value_numeric reporting_limit unit_as_reported unit_normalized basis statistic source_id source_url source_locator primary_source_url primary_source_locator primary_verification_status reuse_license reuse_attribution dataset_version".split()
FISH_FIELDS = "release_record_id event_id site_id location_country_code event_type record_grain observation_date observation_start_date observation_end_date date_precision publication_date review_status source_url source_locator source_id dataset_version".split()
NEWS_FIELDS = "article_id mention_id publication_date event_date event_location event_country claim_type linked_fish_observation_id source_url source_locator source_language outlet headline dataset_version".split()
SOURCE_FIELDS = "release_source_id publisher title source_url country_codes coverage access_status status measurement_count event_count mention_count publisher_country_code source_language license license_url attribution last_checked dataset_version".split()
DOCUMENTED = {"th-nk-2026-11-24", "cn-jinghong-2014-mortality"}


def csv_file(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream, strict=True))


def checked_rows(zip_file, manifest, name):
    expected = manifest["tables"][name]
    raw = zip_file.read(expected["file"])
    if sha256(raw).hexdigest() != expected["sha256"]:
        raise ValueError(f"Unexpected digest in {name}")
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")), strict=True)
    rows = list(reader)
    if len(rows) != expected["rows"] or reader.fieldnames != expected["columns"]:
        raise ValueError(f"Manifest and CSV disagree for {name}")
    return rows


def public_link(value):
    address = urlsplit(value)
    return value if address.scheme in ("https", "http") and address.hostname and not (
        address.username or address.password or address.hostname in {"localhost", "127.0.0.1", "::1"}
    ) else ""


def projection(row, fields):
    return {field: public_link(row.get(field, "")) if field.endswith("_url") else row.get(field, "") for field in fields}


def span(rows, fields):
    values = [row.get(field, "") for row in rows for field in fields]
    dates = sorted(value for value in values if DATE.fullmatch(value))
    return [dates[0], dates[-1]] if dates else []


def observation_label(row):
    if row["review_status"] in {"suspected", "disputed", "conflicting_totals"}:
        return "Unresolved or disputed report"
    if row["event_id"] in DOCUMENTED:
        return "Documented fish observation"
    if row["review_status"] == "secondary_lab_report":
        return "Reported laboratory finding"
    return "Reported sighting or event"


def countries_in(value):
    return set(re.findall(r"\b(?:MM|TH|CN|LA|KH|VN)\b", value))


def write_csv(output, filename, fields, rows):
    path = output / filename
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    return dict(file=filename, rows=len(rows), sha256=sha256(path.read_bytes()).hexdigest())


def export(archive, allowlist, output):
    pointer = json.loads((archive.parent / "manifest.json").read_text(encoding="utf-8"))
    if sha256(archive.read_bytes()).hexdigest() != pointer["archive_sha256"]:
        raise ValueError("Redistribution archive checksum failed")
    licenses = {row["source_id"]: row for row in csv_file(allowlist)}
    with ZipFile(archive) as bundle:
        manifest = json.loads(bundle.read("manifest.json"))
        if manifest.get("edition") != "Redistribution edition" or pointer["tables"] != manifest["tables"]:
            raise ValueError("Supply the validated redistribution edition")
        all_rows = {table: checked_rows(bundle, manifest, table) for table in (
            "environmental_samples", "sites", "fish_events", "news_mentions", "source_catalog", "source_audit",
        )}
    version = manifest["version"]
    sites = {row["site_id"]: row for row in all_rows["sites"]}
    site_fields = ["site_name", "river_name", "location_precision"]

    def with_site(row):
        site = sites.get(row["site_id"], {})
        return dict(site_name=site.get("site_name_en") or site.get("site_name_normalized") or site.get("site_name_as_reported") or row["site_id"],
                    river_name=site.get("water_body_en") or site.get("water_body_normalized", ""),
                    location_precision=site.get("geographic_precision", ""))

    measured = []
    for row in all_rows["environmental_samples"]:
        license = licenses.get(row["source_id"])
        if not license or row["reuse_license"] != license["license"]:
            raise ValueError(f"Unapproved measurement source {row['source_id']}")
        if not row["source_locator"] or not public_link(row["source_url"]):
            raise ValueError(f"Measurement provenance missing {row['record_id']}")
        checked = row["primary_verification_status"] == "matched_primary_monitoring_table"
        grouped = "summary" in row["record_grain"]
        evidence = "Matched to primary table" if checked else "Published station summary" if grouped else "Verified publisher measurement"
        measured.append(projection(row, WATER_FIELDS) | with_site(row) | {"evidence_status": evidence})
    events = [projection(row, FISH_FIELDS) | with_site(row) | {"evidence_status": observation_label(row)}
              for row in all_rows["fish_events"] if public_link(row["source_url"])]
    mentions = [projection(row, NEWS_FIELDS) for row in all_rows["news_mentions"] if public_link(row["source_url"])]
    all_ids = {row["event_id"] for row in events}
    if any(row["linked_fish_observation_id"] and row["linked_fish_observation_id"] not in all_ids for row in mentions):
        raise ValueError("News citation points to an omitted fish event")
    if len({row["mention_id"] for row in mentions}) != len(mentions) or len(all_ids) != len(events):
        raise ValueError("Duplicate observation or mention key")
    water_counts = Counter(row["source_id"] for row in measured)
    event_counts = Counter(row["source_id"] for row in events)
    mention_counts = Counter(row["article_id"] for row in mentions)
    coverage_index = defaultdict(set)
    for row in [*measured, *events]:
        coverage_index[row["source_id"]].update(countries_in(row["location_country_code"]))
    for row in mentions:
        coverage_index[row["article_id"]].update(countries_in(row["event_country"]))
    audits = {row["source_id"]: row for row in all_rows["source_audit"]}
    sources = []
    for row in all_rows["source_catalog"]:
        if not (url := public_link(row["source_url"])):
            continue
        source_id, article_id = row["source_id"], row["article_id"]
        audit = audits.get(source_id, {})
        country = coverage_index[source_id or article_id] | countries_in(audit.get("country_codes", "")) | countries_in(row["geography"])
        license = licenses.get(source_id, {})
        count, event_count, news_count = water_counts[source_id], event_counts[source_id], mention_counts[article_id]
        raw_status = audit.get("access_status") or row["access_status"]
        if count:
            status = "Licensed measurements"
        elif event_count or news_count:
            status = "Published citation indexed"
        elif any(text in raw_status for text in ("inaccessible", "unavailable", "403", "401", "429", "required")):
            status = "Access or export limited"
        else:
            status = "Cataloged source"
        coverage = row["coverage_as_reported"] or " to ".join(filter(None, (row["coverage_start"], row["coverage_end"])))
        if not coverage:
            coverage = audit.get("coverage") or (f"Published {row['publication_date']}" if row["publication_date"] else "")
        sources.append(dict(
            release_source_id=row["release_source_id"], publisher=row["publisher"], title=row["title"], source_url=url,
            country_codes="|".join(code for code in COUNTRIES if code in country), coverage=coverage,
            access_status=raw_status, status=status, measurement_count=count, event_count=event_count,
            mention_count=news_count, publisher_country_code=row["publisher_country_code"], source_language=row["source_language"],
            license=license.get("license", ""), license_url=license.get("license_url", ""),
            attribution=license.get("attribution", ""), last_checked=audit.get("checked_date") or row["access_date"], dataset_version=version,
        ))
    output.mkdir(parents=True, exist_ok=True)
    files = {
        "water": write_csv(output, "environmental.csv", WATER_FIELDS + site_fields + ["evidence_status"], measured),
        "fish": write_csv(output, "fish-events.csv", FISH_FIELDS + site_fields + ["evidence_status"], events),
        "news": write_csv(output, "news-mentions.csv", NEWS_FIELDS, mentions),
        "sources": write_csv(output, "sources.csv", SOURCE_FIELDS, sources),
    }
    coverage = {}
    for country in COUNTRIES:
        local_water = [row for row in measured if row["location_country_code"] == country]
        local_fish = [row for row in events if row["location_country_code"] == country]
        local_news = [row for row in mentions if country in countries_in(row["event_country"])]
        coverage[country] = dict(
            measurements=len(local_water), fish_events=len(local_fish),
            articles=len({row["article_id"] for row in local_news}), mentions=len(local_news),
            water_span=span(local_water, ("sample_date", "sampling_start_date", "sampling_end_date")),
            event_span=span(local_fish, ("observation_date", "observation_start_date", "observation_end_date")),
        )
    public = dict(version=version, release_date=manifest["release_date"], edition="Public dashboard edition", files=files,
                  article_count=len({row["article_id"] for row in mentions}), coverage=coverage)
    (output / "release.json").write_text(json.dumps(public, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"version": version, "counts": {key: entry["rows"] for key, entry in files.items()},
                      "articles": public["article_count"]}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--allowlist", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("docs/data"))
    options = parser.parse_args()
    export(options.archive, options.allowlist, options.output)


if __name__ == "__main__":
    main()
