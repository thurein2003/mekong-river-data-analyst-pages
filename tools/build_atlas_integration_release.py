"""Check public atlas joins and build the v1.1 integration manifest and catalog."""

import argparse
import csv
import io
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit

from shapely.geometry import Point, shape
from shapely.prepared import prep


COUNTRIES = {"CN", "MM", "TH", "LA", "KH", "VN"}
VERSION = "1.1.0"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_json(data, name):
    return json.loads((data / name).read_text(encoding="utf-8"))


def read_csv(data, name):
    with (data / name).open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def public_url(value):
    url = urlsplit(value)
    return url.scheme == "https" and bool(url.hostname) and not url.username


def unique(values, name):
    require(len(values) == len(set(values)), f"Duplicate {name}")


def write(path, content, check):
    if check:
        require(path.read_bytes() == content, f"Out-of-date release file {path}")
    else:
        path.write_bytes(content)


def build(data, date, check):
    core = read_json(data, "release.json")
    base = read_json(data, "map-records.json")
    atlas = read_json(data, "atlas-features.geojson")
    water = read_json(data, "water-features.geojson")
    places = read_json(data, "atlas-places.geojson")
    pressures = read_json(data, "pressure-examples.json")
    images = read_json(data, "pressure-photos.json")
    species = read_json(data, "species-release.json")
    pleco = read_json(data, "loricariid-release.json")
    require(core["version"] == base["version"], "Monitoring map index version mismatch")
    measured = read_csv(data, "environmental.csv") + read_csv(data, "water-measurements.csv")
    unique([row["release_record_id"] for row in measured], "measurement IDs across releases")
    unique([(row["source_id"], row["source_locator"], row["site_id"], row["matrix"], row["analyte_normalized"])
            for row in measured], "measurement source locations across releases")
    locations = {row["id"] for row in base["records"]} | {item["id"] for item in atlas["features"] + water["features"]}
    require(all(row["site_id"] in locations for row in measured), "Unresolved monitoring station ID")
    basin = prep(shape(next(item["geometry"] for item in read_json(data, "map-boundaries.json")["features"]
                            if item["properties"]["layer"] == "basin")))
    points = places["features"]
    ids = [item["id"] for item in points]
    unique(ids, "gazetteer IDs")
    require(locations.isdisjoint(ids), "Gazetteer IDs overlap existing location IDs")
    for item in points:
        origin = item["properties"]
        require(origin["country"] in COUNTRIES and origin["id"] == item["id"], f"Invalid gazetteer ID {item['id']}")
        require(basin.covers(Point(item["geometry"]["coordinates"])), f"Place is outside generalized basin {item['id']}")
        require(public_url(origin["source_url"]) and origin["source_locator"], f"Gazetteer provenance {item['id']}")
    unique([entry["id"] for entry in pressures], "pressure topics")
    require(len(pressures) == 13 and {entry["id"] for entry in pressures} == set(images), "Pressure topics and image links")
    for entry in pressures:
        require(not entry["feature_id"] or entry["feature_id"] in locations, f"Unresolved map link {entry['id']}")
        require(all(set(entry[field]) == {"en", "my", "th"} and all(entry[field].values())
                    for field in ["title", "pathway", "example"]), f"Missing language {entry['id']}")
        require(all(public_url(item["url"]) for item in entry["sources"]), f"Pressure reference URL {entry['id']}")
    for key, image in images.items():
        require((data.parent / image["src"]).is_file(), f"Missing photo {key}")
        require(all(public_url(image[field]) for field in ["url", "license_url"]) and image["credit"], f"Photo attribution {key}")

    regions = read_json(data, "species-regions.geojson")["features"]
    region_ids = {row["properties"]["region_id"] for row in regions}
    profiles = set(read_json(data, "species-profiles.json")) | {row["species_id"] for row in read_csv(data, "species-inventory.csv")}
    distribution = read_csv(data, "species-distribution.csv")
    unique([(row["species_id"], row["country_code"], row["waterbody"], row["source_url"], row["source_locator"])
            for row in distribution], "species locality identities")
    require(all(row["species_id"] in profiles and public_url(row["source_url"]) for row in distribution), "Unresolved distribution reference")
    for row in distribution:
        require(bool(row["latitude"]) == bool(row["longitude"]), f"Partial coordinates {row['waterbody']}")
        if row["latitude"]:
            require(-90 <= float(row["latitude"]) <= 90 and -180 <= float(row["longitude"]) <= 180, f"Invalid fish location {row['waterbody']}")
    require(all(row["species_id"] in profiles and row["region_id"] in region_ids
                for row in read_csv(data, "species-ranges.csv")), "Unresolved modeled region link")
    introduced = [item["properties"] for item in read_json(data, "loricariid-occurrences.geojson")["features"]
                  if item["properties"]["country"] in COUNTRIES and item["properties"]["origin"] == "non-native"]
    unique([row["id"] for row in introduced], "introduced fish occurrence IDs")

    old_catalog = read_csv(data, "map-sources.csv")
    known = {row["source_url"] for row in old_catalog}
    rows = []

    def cite(key, publisher, title, url, coverage, status, **terms):
        if url in known:
            return
        known.add(url)
        rows.append({"release_source_id": "gis:integration-" + key, "publisher": publisher, "title": title,
                     "source_url": url, "coverage": coverage, "access_status": "Public source reference",
                     "status": status, "last_checked": date, "dataset_version": VERSION, **terms})

    cite("places", "GeoNames", "GeoNames cities500 populated places", places["source_url"],
         "Published points within the generalized Mekong basin. Coverage varies by country.",
         "Verified geographic extract", country_codes="MM|TH|CN|LA|KH|VN",
         license="CC BY 4.0", license_url="https://creativecommons.org/licenses/by/4.0/", attribution="GeoNames, clipped to the basin.")
    for level, url in enumerate(places["administrative_sources"], 1):
        cite(f"admin-{level}", "GeoNames", f"Administrative names, level {level}", url,
             "Names matched to the codes in the GeoNames populated-place records.", "Verified geographic extract",
             country_codes="MM|TH|CN|LA|KH|VN", license="CC BY 4.0",
             license_url="https://creativecommons.org/licenses/by/4.0/", attribution="GeoNames")
    for entry in pressures:
        for index, source in enumerate(entry["sources"], 1):
            cite(f"{entry['id']}-{index}", source["title"].split(" · ")[0], source["title"], source["url"],
                 entry["title"]["en"], "Reviewed scientific or inventory reference")
    for key, image in images.items():
        cite("photo-" + key, "Wikimedia Commons / " + image["credit"], image["caption"], image["url"],
             image["caption"], "Reuse-checked photograph", license=image["license"],
             license_url=image["license_url"], attribution=image["credit"] + ". " + image["changes"] + ".")

    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=list(old_catalog[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    catalog = "atlas-integration-sources.csv"
    write(data / catalog, buffer.getvalue().encode("utf-8"), check)
    files = ["atlas-places.geojson", "pressure-examples.json", "pressure-photos.json", catalog]
    manifest = {
        "version": VERSION, "release_date": date, "atlas_base_version": atlas["atlas_version"],
        "monitoring_version": core["version"], "water_version": water["version"],
        "species_version": species["version"], "loricariid_version": pleco["version"],
        "place_count": len(points), "places_by_country": dict(sorted(Counter(item["properties"]["country"] for item in points).items())),
        "pressure_topics": len(pressures), "pressure_photos": len(images), "additional_sources": len(rows),
        "water_measurements": len(measured), "species_localities": len(distribution),
        "introduced_occurrences": len(introduced), "introduced_occurrences_in_basin": sum(row["basin_scope"] == "mekong" for row in introduced),
        "sha256": {name: sha256((data / name).read_bytes()).hexdigest() for name in files},
        "photo_sha256": {image["src"]: sha256((data.parent / image["src"]).read_bytes()).hexdigest() for image in images.values()},
    }
    write(data / "atlas-integration-release.json", (json.dumps(manifest, indent=2) + "\n").encode("utf-8"), check)
    print(f"Atlas v{VERSION}: {len(points)} populated places, {len(pressures)} pressure topics, {len(rows)} catalog additions, {len(measured)} measurement rows")
    print(f"Validated release joins, detection-source row identity, URLs, photographs, basin bounds and {len(distribution)} fish localities.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("docs/data"))
    parser.add_argument("--date", default="2026-12-12")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    build(args.data, args.date, args.check)
