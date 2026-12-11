#!/usr/bin/env python3
"""Validate and package the public species data component without changing monitoring rows."""

import argparse
import csv
import hashlib
import json
import math
import re
import zipfile
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "docs" / "data"
COUNTRIES = {"MM", "TH", "CN", "LA", "KH", "VN"}
CANDIDATES = ("bagarius-lica", "bagarius-suchus", "bagarius-vegrandis")
FIELDS = (
    "summary", "identification", "habitat", "behavior", "ecologicalRole", "risks", "humanUse", "health",
)
SEAFDEC = "https://repository.seafdec.org/bitstream/handle/20.500.12066/7495/AR2023.pdf?sequence=2#page=31"
SEAFDEC_NAMES = {
    "anabas-testudineus", "trichopodus-microlepis", "henicorhynchus-siamensis",
    "oreochromis-aureus", "labiobarbus-siamensis", "macrognathus-siamensis",
}
LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/"


def read_csv(file):
    with file.open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def write_csv(filename, headers, rows):
    with (DATA / filename).open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=headers, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def require_link(url):
    address = urlsplit(url)
    if address.scheme != "https" or not address.hostname or address.username or address.password:
        raise ValueError(f"Invalid public citation URL: {url!r}")
    return url


def registry_order(rows, field):
    index = {row[field]: row for row in rows}
    if len(rows) != len(index):
        raise ValueError(f"Duplicate {field}")
    return index


def location_rows(key, records):
    for record in records:
        country = record.get("country", "")
        lat, lon = record.get("latitude"), record.get("longitude")
        if country and country not in COUNTRIES:
            raise ValueError(f"Unknown country code for {key}: {country}")
        if (lat is None) != (lon is None):
            raise ValueError(f"Partial coordinate for {key}")
        if lat is not None and not (math.isfinite(lat) and math.isfinite(lon) and 7 <= lat <= 35 and 92 <= lon <= 111):
            raise ValueError(f"Coordinate outside the regional envelope for {key}")
        yield dict(
            species_id=key, country_code=country, waterbody=record["waterbody"],
            origin=record.get("origin", ""), latitude=lat, longitude=lon,
            precision=record.get("precision", ""), source_url=require_link(record["source"]),
            source_locator=record.get("locator", ""),
        )


def make_source_catalog(references, image_rows, checked):
    header = list(read_csv(DATA / "sources.csv")[0])
    rows = [
        dict(release_source_id="species:cowx-checklist", publisher="Cowx et al. / Taylor & Francis",
             title="Mekong Fish Species List · supplementary workbook", source_url="https://doi.org/10.6084/m9.figshare.27034398.v1",
             coverage="Mekong–Lancang basin checklist names; no country field", access_status="Publisher-deposited workbook",
             status="Published checklist", license="CC BY 4.0", license_url=LICENSE_URL,
             attribution="Cowx et al., Understanding the Threats to Fish Migration; worksheet MekongFishSpecies."),
        dict(release_source_id="species:sun-model", publisher="Sun et al. / Zenodo",
             title="Mekong fish connectivity study data archive", source_url="https://doi.org/10.5281/zenodo.15273072",
             coverage="Modeled potential sub-basin distribution summarized by ecoregion", access_status="Publisher-deposited dataset",
             status="Modeled potential distribution", license="CC BY 4.0", license_url=LICENSE_URL,
             attribution="Sun et al. 2025; HydroBASINS geometry (Lehner and Grill). Regional simplification and join by this project."),
        dict(release_source_id="species:fishbase", publisher="FishBase / Froese and Pauly",
             title="FishBase species and common names, snapshot v24.07", source_url="https://www.fishbase.org/",
             coverage="Name-matched species-wide traits and source-language names", access_status="Source Cooperative snapshot",
             status="Species reference", license="CC BY-NC 4.0", license_url="https://creativecommons.org/licenses/by-nc/4.0/",
             attribution="FishBase, Froese and Pauly (editors); v24.07 via rOpenSci and Source Cooperative. Individual records retain FishBase source links and reference IDs."),
        dict(release_source_id="species:gbif", publisher="GBIF Secretariat",
             title="GBIF backbone and literature-linked specimen records", source_url="https://www.gbif.org/",
             coverage="Taxonomic and occurrence reference portal; country evidence requires a basin locality", access_status="Source reference",
             status="Species reference"),
        dict(release_source_id="species:mrc-fadm", publisher="Mekong River Commission",
             title="Fish Abundance and Diversity Monitoring Report 2018–2022",
             source_url="https://www.mrcmekong.org/publications/fish-abundance-and-diversity-monitoring-report-2018-2022-2/",
             coverage="Lower Mekong fish monitoring", access_status="Publisher report",
             status="Species reference"),
        dict(release_source_id="species:seafdec", publisher="SEAFDEC",
             title="SEAFDEC 2023 annual report · Kampong Cham fish catch composition",
             source_url=SEAFDEC, country_codes="KH", coverage="Kampong Cham, Cambodia · 2022–2023", access_status="Published catch table",
             status="Species reference"),
    ]
    already = {row["source_url"] for row in rows}
    for ref in references:
        if ref["source_url"] in already:
            continue
        already.add(ref["source_url"])
        short = hashlib.sha256(ref["source_url"].encode()).hexdigest()[:12]
        rows.append(dict(
            release_source_id=f"species:reference-{short}", title=ref["title"],
            source_url=ref["source_url"], coverage="Linked to specific catalog profiles",
            access_status="Cited publication or source record", status="Species reference",
        ))
    for image in image_rows:
        short = hashlib.sha256(image["source_url"].encode()).hexdigest()[:12]
        if image["source_url"] in already:
            continue
        already.add(image["source_url"])
        rows.append(dict(release_source_id=f"species:photo-{short}", publisher=image["credit"],
                         title=f"Reference photograph · {image['species_id']}", source_url=image["source_url"],
                         coverage="Reference specimen photograph", access_status="Reuse-cleared media",
                         status="Species photograph", license=image["license"], license_url=image["license_url"],
                         attribution=image.get("note", "")))
    for row in rows:
        row["last_checked"] = checked
    write_csv("species-sources.csv", header, rows)


def build(version, release_date):
    checklists = registry_order(read_csv(DATA / "species-inventory.csv"), "species_id")
    profiles = json.loads((DATA / "species-profiles.json").read_text(encoding="utf-8"))
    images = json.loads((DATA / "species-images.json").read_text(encoding="utf-8"))
    ranges = read_csv(DATA / "species-ranges.csv")
    fishbase = registry_order(read_csv(DATA / "species-fishbase.csv"), "species_id")
    fishbase_names = read_csv(DATA / "species-fishbase-names.csv")
    keys = set(checklists) | set(profiles)
    if len(keys) < 1393:
        raise ValueError("Incomplete species checklist")
    if (fishbase.keys() | {row["species_id"] for row in fishbase_names}) - keys:
        raise ValueError("FishBase fields reference missing catalog rows")
    if images.keys() - keys:
        raise ValueError(f"Photographs have unknown species IDs: {images.keys() - keys}")
    if {row["species_id"] for row in ranges} - checklists.keys():
        raise ValueError("Modeled links reference missing checklist rows")

    taxonomy, local, distribution, traits, conservation, synonym, photos, references = (
        [] for _ in range(8)
    )
    for key in sorted(keys):
        if not re.fullmatch(r"[a-z0-9-]+", key):
            raise ValueError(f"Invalid stable taxon ID {key}")
        row, profile = checklists.get(key, {}), profiles.get(key, {})
        refs = profile.get("references", [])
        source_urls = [require_link(ref["url"]) for ref in refs]
        for ref in refs:
            references.append(dict(species_id=key, title=ref["title"], source_url=ref["url"], note=ref.get("note", "")))
        if row:
            references.append(dict(species_id=key, title="Cowx et al. · Mekong Fish Species List",
                                   source_url=require_link(row["source_url"]), note=row["source_locator"]))
        places = list(location_rows(key, profile.get("distribution", [])))
        if key in SEAFDEC_NAMES:
            places.append(dict(
                species_id=key, country_code="KH", waterbody="Mekong River, Kampong Cham · 2022–2023",
                origin="", latitude="", longitude="", precision="Provincial catch survey",
                source_url=SEAFDEC, source_locator="Annual Report 2023 · Kampong Cham catch table, PDF p. 31",
            ))
            references.append(dict(species_id=key, title="SEAFDEC 2023 · Mekong River catch composition",
                                   source_url=SEAFDEC, note="Reported fish species in the Kampong Cham 2022–2023 catch survey."))
        distribution.extend(places)
        common_source = (
            (source_urls[0] if source_urls else "")
            if profile.get("commonName") else row["source_url"] if row.get("english_common_name")
            else fishbase.get(key, {}).get("source_url", "")
        )
        taxonomy.append(dict(
            species_id=key, scientific_name=profile.get("scientificName") or row.get("scientific_name"),
            common_name=profile.get("commonName") or row.get("english_common_name") or fishbase.get(key, {}).get("common_name", ""),
            common_name_source_url=common_source,
            family=profile.get("family") or row.get("family", ""), order=profile.get("order") or row.get("order", ""),
            authority=row.get("authority", ""), country_codes="|".join(sorted({p["country_code"] for p in places if p["country_code"]})),
            verification_status=row.get("verification_status", "Published taxon profile"),
            source_url=row.get("source_url") or (source_urls[0] if source_urls else ""),
            profile_depth="reviewed narrative" if profile else "checklist entry",
        ))
        for record in profile.get("names", []):
            local.append(dict(species_id=key, country_code=record["country"], language=record["language"],
                              name=record["name"], source_url=require_link(record["source"]), provider="Profile reference"))
        for record in profile.get("synonyms", []):
            synonym.append(dict(species_id=key, historical_name=record["name"],
                                note=record.get("note", ""), source_url=require_link(record["source"])))
        for field in FIELDS:
            if profile.get(field):
                traits.append(dict(species_id=key, trait=field, description=profile[field],
                                   profile_bibliography="|".join(dict.fromkeys(source_urls))))
        value = profile.get("conservation")
        if value:
            conservation.append(dict(species_id=key, status=value["status"], assessment_year=value.get("year", ""),
                                     source_url=require_link(value["source"]), note=value.get("note", value.get("context", ""))))
        if row.get("conservation_status"):
            conservation.append(dict(species_id=key, status=row["conservation_status"], assessment_year="",
                                     source_url=row["source_url"], note=f'Checklist as published · {row["source_locator"]}'))
        photo = images.get(key)
        if photo:
            path = ROOT / "docs" / photo["src"]
            if not path.is_file() or not photo.get("credit") or not photo.get("license") or not photo.get("licenseUrl"):
                raise ValueError(f"Incomplete image evidence for {key}")
            photos.append(dict(species_id=key, asset=photo["src"], credit=photo["credit"],
                               source_url=require_link(photo["source"]), license=photo["license"],
                               license_url=require_link(photo["licenseUrl"]), note=photo.get("note", "")))

    existing_names = {(r["species_id"], r["country_code"], r["name"].casefold()) for r in local}
    for record in fishbase_names:
        identity = (record["species_id"], record["country_code"], record["name"].casefold())
        if identity in existing_names:
            continue
        existing_names.add(identity)
        local.append(dict(
            species_id=record["species_id"], country_code=record["country_code"],
            language=record["language"], name=record["name"], source_url=record["source_url"],
            provider="FishBase", source_ref_no=record["fishbase_ref_no"], license=record["license"],
        ))

    health = [
        dict(species_id=key, case_event_id=event, relationship="Candidate genus only",
             evidence_status="Case species unresolved", source_url=source)
        for key in CANDIDATES if key in keys
        for event, source in [
            ("th-loei-2026-04-21", "https://csite.thaipbs.or.th/newsdetail/54495"),
            ("th-nk-2026-11-24", "https://www.tnews.co.th/social/social-news/664416"),
            ("th-cr-2025-pbs", "https://theactive.thaipbs.or.th/news/pollution-20250521-2"),
        ]
    ]
    table_specs = {
        "species.csv": (("species_id","scientific_name","common_name","common_name_source_url","family","order","authority","country_codes","verification_status","source_url","profile_depth"), taxonomy),
        "species-distribution.csv": (("species_id","country_code","waterbody","origin","latitude","longitude","precision","source_url","source_locator"), distribution),
        "species-local-names.csv": (("species_id","country_code","language","name","source_url","provider","source_ref_no","license"), local),
        "species-historical-names.csv": (("species_id","historical_name","note","source_url"), synonym),
        "species-traits.csv": (("species_id","trait","description","profile_bibliography"), traits),
        "species-conservation.csv": (("species_id","status","assessment_year","source_url","note"), conservation),
        "species-image-metadata.csv": (("species_id","asset","credit","source_url","license","license_url","note"), photos),
        "species-health-links.csv": (("species_id","case_event_id","relationship","evidence_status","source_url"), health),
        "species-references.csv": (("species_id","title","source_url","note"), references),
    }
    for filename, (fields, rows) in table_specs.items():
        write_csv(filename, fields, rows)
    make_source_catalog(references, photos, release_date)
    table_counts = {filename: len(rows) for filename, (_, rows) in table_specs.items()}
    table_counts.update({"species-inventory.csv": len(checklists), "species-ranges.csv": len(ranges),
                         "species-sources.csv": len(read_csv(DATA / "species-sources.csv")),
                         "species-fishbase.csv": len(fishbase), "species-fishbase-names.csv": len(fishbase_names)})
    monitoring = json.loads((DATA / "release.json").read_text(encoding="utf-8"))
    for key, table in monitoring["files"].items():
        path = DATA / table["file"]
        if hashlib.sha256(path.read_bytes()).hexdigest() != table["sha256"] or len(read_csv(path)) != table["rows"]:
            raise ValueError(f"Monitoring release verification failed for {key}")
    case_ids = {record["event_id"] for record in read_csv(DATA / monitoring["files"]["fish"]["file"])}
    if {record["case_event_id"] for record in health} - case_ids:
        raise ValueError("Fish health cross-reference points outside the monitoring index")
    region_ids = {feature["properties"]["region_id"] for feature in json.loads((DATA / "species-regions.geojson").read_text())["features"]}
    if {row["region_id"] for row in ranges} - region_ids:
        raise ValueError("A modeled link references a missing ecoregion")
    validation = {
        "result": "passed", "release": version, "checked_on": release_date,
        "catalog_ids": len(keys), "monitoring_component": monitoring["version"],
        "checks": {
            "monitoring_manifest_checksums_and_counts": "passed",
            "unique_catalog_ids_and_link_integrity": "passed",
            "reviewed_coordinate_pairs_and_regional_bounds": "passed",
            "mapped_ecoregion_ids_and_case_event_ids": "passed",
            "image_source_credit_and_license_metadata": "passed",
        },
        "documented_scope": [
            "Published inventory names include historical and open identifications.",
            "Modeled ecoregions remain separate from documented localities.",
            "Pla Khae cases have unresolved species identification.",
        ],
    }
    (DATA / "species-validation.json").write_text(json.dumps(validation, indent=2) + "\n", encoding="utf-8")
    inputs = ("species-profiles.json", "species-images.json", "species-regions.geojson", "species-validation.json")
    release = {
        "version": version, "release_date": release_date, "monitoring_version": monitoring["version"],
        "species_count": len(keys), "checklist_rows": len(checklists), "reviewed_profiles": len(profiles),
        "documented_photo_count": len(photos), "distribution_records": len(distribution),
        "fishbase_species": len(fishbase), "local_name_rows": len(local),
        "modeled_region_links": len(ranges), "species_with_modeled_regions": len({row["species_id"] for row in ranges}),
        "open_or_historical_names": sum(row["verification_status"] != "Published basin checklist name" for row in checklists.values()),
        "country_profile_counts": {code: len({r["species_id"] for r in distribution if r["country_code"] == code}) for code in sorted(COUNTRIES)},
        "files": {name: {"sha256": hashlib.sha256((DATA / name).read_bytes()).hexdigest(), **({"rows": table_counts[name]} if name in table_counts else {})}
                  for name in sorted((*table_counts, *inputs))},
    }
    manifest = DATA / "species-release.json"
    manifest.write_text(json.dumps(release, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    archive = DATA / f"mekong-species-v{version}.zip"
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as handle:
        for filename in [*(sorted(table_counts)), "species-regions.geojson", "species-release.json", "species-validation.json", "SPECIES_DATA_DICTIONARY.md", "SPECIES_CHANGELOG.md"]:
            path = ROOT / filename if filename.endswith(".md") else DATA / filename
            item = zipfile.ZipInfo(filename)
            handle.writestr(item, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    parent = DATA / "release.json"
    combined = json.loads(parent.read_text(encoding="utf-8"))
    combined["species_catalog"] = {
        "version": version, "manifest": manifest.name, "archive": archive.name, "taxa": len(keys),
    }
    parent.write_text(json.dumps(combined, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in release.items() if key != "files"}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", required=True)
    parser.add_argument("--date", required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"\d+\.\d+\.\d+", args.version) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", args.date):
        parser.error("Use a semantic version and an ISO date.")
    build(args.version, args.date)
