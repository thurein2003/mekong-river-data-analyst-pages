"""Build the public Mekong atlas from reviewed sources and existing releases."""

import argparse
import csv
import hashlib
import io
import json
import re
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile

from shapely.geometry import Point, mapping, shape
from shapely.prepared import prep

FIELDS = (
    "id name local_name category subtype country country_codes province township latitude longitude "
    "coordinate_accuracy river watershed operational_status reported_date description environmental_findings "
    "environmental_risks source_url source_locator evidence_status photo_url photographer photo_license "
    "photo_license_url last_updated source_license source_id"
).split()
COUNTRIES = {"CHN": "CN", "THA": "TH", "MMR": "MM", "LAO": "LA", "KHM": "KH", "VNM": "VN"}
METALS = {"arsenic", "lead", "cadmium", "mercury", "zinc", "copper", "manganese",
          "chromium", "nickel", "iron", "aluminium", "aluminum", "antimony"}
DATE = re.compile(r"\d{4}-\d{2}-\d{2}$")
SOURCE_HYDROWASTE = "https://doi.org/10.6084/m9.figshare.14847786.v1"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def csv_rows(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def valid_url(url):
    result = urlsplit(url)
    return result.scheme == "https" and result.hostname and not result.username and not result.password


def point_feature(id_, lon, lat, **properties):
    geometry = None if lon is None or lat is None else mapping(Point(lon, lat))
    return {"type": "Feature", "id": id_, "properties": {"id": id_, **properties}, "geometry": geometry}


def old_records(data, checked):
    for row in read_json(data / "map-records.json")["records"]:
        yield point_feature(
            row["id"], row["lon"], row["lat"], name=row["name"], category=row["kind"],
            local_name=row.get("nameAsReported", ""), country=row["country"], province=row.get("province", ""),
            river=row.get("river", ""), watershed="Mekong", coordinate_accuracy=row["coordinateScope"],
            reported_date=row.get("date") or " – ".join(filter(None, (row.get("startDate"), row.get("endDate")))),
            observation_start_date=row.get("startDate", ""), observation_end_date=row.get("endDate", ""),
            date_precision=row.get("datePrecision", ""), description=row["summary"], evidence_status=row["evidence"],
            source_url=row["sourceUrl"], source_locator=row["sourceLocator"], last_updated=checked,
            location_reference_url=row.get("locationSourceUrl", ""), release_record_id=row["recordId"],
            station_code=row.get("stationCode", ""), site_id=row.get("siteId", ""),
            source_license=row.get("reuseAttribution", "") or "Existing public research index; review the cited source for reuse",
            source_id="monitoring-release",
        )


def wastewater(archive, basin, checked):
    with ZipFile(archive) as bundle:
        csv_name = next(name for name in bundle.namelist() if name.endswith(".csv") and "__MACOSX" not in name)
        with bundle.open(csv_name) as stream:
            for row in csv.DictReader(io.TextIOWrapper(stream, encoding="cp1252")):
                country = COUNTRIES.get(row["CNTRY_ISO"])
                if not country or not row["LAT_WWTP"] or not row["LON_WWTP"]:
                    continue
                lon, lat = float(row["LON_WWTP"]), float(row["LAT_WWTP"])
                if not basin.covers(Point(lon, lat)):
                    continue
                plant = row["WWTP_NAME"].strip()
                if plant.lower() in {"not reported", "not available", "n/a", "nan", "-99"}:
                    plant = ""
                yield point_feature(
                    "hydrowaste-" + row["WASTE_ID"], lon, lat,
                    name=plant or "Wastewater treatment facility " + row["WASTE_ID"], category="industry",
                    subtype="Wastewater treatment plant", country=country, watershed="Mekong",
                    coordinate_accuracy="HydroWASTE plant position; source accuracy flag " + row["QUAL_LOC"],
                    operational_status="" if row["STATUS"].lower() == "not reported" else row["STATUS"],
                    description="Wastewater treatment plant in the historical HydroWASTE inventory. Its treatment level and outfall position may be estimated.",
                    evidence_status="Published facility inventory", source_url=SOURCE_HYDROWASTE,
                    source_locator=f"{csv_name}; WASTE_ID {row['WASTE_ID']}", last_updated=checked,
                    source_license="CC BY 4.0", source_id="hydrowaste",
                    source_record_id=row["ORG_ID"], source_location_flag=row["QUAL_LOC"],
                    estimated_outfall_latitude=row["LAT_OUT"], estimated_outfall_longitude=row["LON_OUT"],
                    documented_inventory_status=row["STATUS"], inventory_release_year="2021",
                    treatment_level_as_reported=row["LEVEL"], treatment_level_quality=row["QUAL_LEVEL"],
                )


def protected_points(checked):
    # Coordinates are the published area reference points, not a protected-area boundary.
    def dd(d, m, s=0):
        return d + m / 60 + s / 3600

    sites = [
        ("1098", "Bung Khong Long Non-Hunting Area", "เขตห้ามล่าสัตว์ป่าบึงโขงหลง", "TH",
         "Nong Khai (designation record)", "Bung Khong Long", "", dd(103, 58, 59), dd(17, 59), "2001-07-05",
         "The national information sheet identifies the freshwater lake and floodplain as fish habitat used by local fisheries.",
         "https://rsis.ramsar.org/sites/default/files/rsiswp_search/exports/Ramsar-Sites-annotated-summary-Thailand.pdf#page=1",
         "Site 1098, national annotated list, p. 1"),
        ("1941", "Beung Kiat Ngong Wetlands", "", "LA", "Champasak", "Pathoumphone", "Xe Khampho",
         dd(106, 3, 30.9), dd(14, 45, 52.2), "2010-06-16",
         "The information sheet identifies a river-connected wetland that supports fish spawning and seasonal movement.",
         "https://rsis.ramsar.org/RISapp/files/RISrep/LA1941RIS.pdf#page=3", "Site 1941, information sheet p. 3 §8"),
        ("999", "Mekong River north of Stung Treng", "", "KH", "Stung Treng", "", "Mekong",
         dd(106, 0), dd(13, 44), "1999-06-23",
         "A Ramsar-designated section of the main channel, with seasonally flooded habitat and river pools.",
         "https://rsis.ramsar.org/RISapp/files/RISrep/KH999RIS.pdf#page=3", "Site 999, information sheet p. 3 §8"),
        ("2000", "Tram Chim National Park", "Vườn quốc gia Tràm Chim", "VN", "Dong Thap", "Tam Nong", "Mekong Delta",
         dd(105, 30, 12), dd(10, 42, 49), "2012-02-02",
         "Protected Plain of Reeds wetlands. The marker represents the centre of the largest management zone.",
         "https://rsis.ramsar.org/RISapp/files/RISrep/VN2000RIS.pdf#page=3", "Site 2000, information sheet p. 3 §8, Zone A1"),
    ]
    for code, name, local, country, province, township, river, lon, lat, reported, description, url, locator in sites:
        yield point_feature(
            f"ramsar-{code}", lon, lat, name=name, local_name=local, category="protected",
            subtype="Ramsar wetland", country=country, province=province, township=township, river=river,
            watershed="Mekong", coordinate_accuracy="Published wetland area reference point",
            reported_date=reported, date_role="designation date", description=description,
            evidence_status="Published protected-area designation", source_url=url, source_locator=locator,
            source_license="Factual extract of designation and coordinates; publisher documents linked",
            source_id="ramsar", last_updated=checked,
        )
    yield point_feature(
        "wikidata-q917862", dd(102, 42, 56), dd(17, 52, 42),
        name="First Thai–Lao Friendship Bridge", local_name="สะพานมิตรภาพไทย–ลาว แห่งที่ 1",
        category="infrastructure", subtype="Road and rail crossing", country_codes="TH|LA",
        province="Nong Khai / Vientiane", river="Mekong", watershed="Mekong",
        coordinate_accuracy="Wikidata reference point on the international crossing",
        description="Road and rail bridge across the Mekong between Nong Khai and Vientiane.",
        evidence_status="Published geographic reference", source_url="https://www.wikidata.org/wiki/Q917862",
        source_locator="Q917862; P625 coordinate, P177 crossing", source_license="CC0",
        source_id="wikidata", last_updated=checked,
    )


def validate_feature(feature):
    props = feature["properties"]
    if feature["id"] != props["id"] or not all(props.get(k) for k in ("id", "name", "category", "source_url", "evidence_status")):
        raise ValueError(f"Incomplete geographic record {feature['id']}")
    if not valid_url(props["source_url"]):
        raise ValueError(f"Invalid source link for {feature['id']}")
    geometry = feature["geometry"]
    if geometry:
        spatial = shape(geometry)
        minlon, minlat, maxlon, maxlat = spatial.bounds
        if spatial.is_empty or not spatial.is_valid or not (84 <= minlon <= maxlon <= 114 and 7 <= minlat <= maxlat <= 36):
            raise ValueError(f"Invalid basin geometry for {feature['id']} with {spatial.bounds}")
        if geometry["type"] == "Point":
            props["longitude"], props["latitude"] = geometry["coordinates"]
    if props.get("last_updated"):
        date.fromisoformat(props["last_updated"])


def water_series(data, features, release_version):
    def parameter_rows():
        station_ids = {f["id"] for f in features if f["properties"]["category"] == "station"}
        for row in csv_rows(data / "environmental.csv"):
            if row["site_id"] not in station_ids or row["analyte_normalized"] not in METALS:
                continue
            begin = row["sample_date"] or row["sampling_start_date"]
            end = row["sample_date"] or row["sampling_end_date"] or begin
            raw = row["reporting_limit"] if row["qualifier"] == "<" else row["value_numeric"]
            if row["qualifier"] not in ("<", "=") or not DATE.fullmatch(begin) or not raw:
                continue
            yield (row["site_id"], row["analyte_normalized"], row["matrix"], row["unit_normalized"]), {
                "record_id": row["release_record_id"], "start_date": begin, "end_date": end, "plot_value": raw,
                "qualifier": row["qualifier"], "original_result": row["result_as_reported"],
                "original_unit": row["unit_as_reported"], "source_url": row["primary_source_url"] or row["source_url"],
                "source_locator": row["primary_source_locator"] or row["source_locator"],
                "site_id": row["site_id"], "dataset_version": release_version,
                "evidence_status": row["evidence_status"], "date_precision": row["date_precision"],
                "record_grain": row["record_grain"],
            }
    groups = defaultdict(list)
    for key, row in parameter_rows():
        groups[key].append(row)
    index = defaultdict(list)
    for (site, param, matrix, unit), rows in sorted(groups.items()):
        if len({r["start_date"] for r in rows}) < 2:
            continue
        rows.sort(key=lambda record: (record["start_date"], record["record_id"]))
        index[site].append({"parameter": param, "matrix": matrix, "unit": unit, "records": rows})
    return index


def river_routes(network):
    """Find paths only over the reviewed, directed SWORD edges."""
    reaches = {f["properties"]["id"]: f["properties"] for f in network["features"]}
    source = network["features"][0]["properties"]["source_url"]
    station_links = network["stationLinks"]
    all_links = {**station_links, **network["facilityLinks"]}
    result = defaultdict(list)
    for origin, start in all_links.items():
        paths = {start["reachId"]: []}
        queue = [start["reachId"]]
        for reach in queue:
            for next_id in reaches[reach]["routeNextIds"]:
                if next_id not in paths:
                    paths[next_id] = [*paths[reach], next_id]
                    queue.append(next_id)
        for station, end in station_links.items():
            if origin == station or end["reachId"] not in paths:
                continue
            if start["reachId"] == end["reachId"]:
                gap = (end["fractionAlong"] - start["fractionAlong"]) * reaches[start["reachId"]]["length_m"]
                if gap <= start["distanceM"] + end["distanceM"]:
                    continue
            path = [start["reachId"], *paths[end["reachId"]]]
            details = {
                "source_url": source, "path": path,
                "origin_offset_m": start["distanceM"], "destination_offset_m": end["distanceM"],
                "origin_reach_id": start["reachId"], "destination_reach_id": end["reachId"],
            }
            result[origin].append({"id": station, "direction": "downstream", **details})
            result[station].append({"id": origin, "direction": "upstream", **details})
    return result


def build(args):
    data = args.data
    base = read_json(data / "map-boundaries.json")
    basin = prep(shape(next(f["geometry"] for f in base["features"] if f["properties"]["layer"] == "basin")))
    release = read_json(data / "release.json")
    features = list(old_records(data, args.date)) + list(protected_points(args.date))
    features.extend(wastewater(args.wastewater, basin, args.date))
    for path in args.geometry:
        features.extend(read_json(path)["features"])
    features.sort(key=lambda feature: (feature["properties"]["category"], feature["id"]))
    ids = {f["id"] for f in features}
    if len(ids) != len(features):
        raise ValueError("Duplicate feature IDs")
    photos = {}
    for feature in features:
        validate_feature(feature)
        props = feature["properties"]
        items = props.get("photos", [])
        for item in items:
            if (not valid_url(item["url"]) or not valid_url(item["license_url"])
                or not item["photographer"] or not (data.parent / item["asset"]).is_file()):
                raise ValueError(f"Missing photo attribution or asset for {feature['id']}")
        if items:
            photos[feature["id"]] = [
                {**item, "credit": item["photographer"], "alt": item.get("caption", props["name"])} for item in items
            ]
    network_path = data / "atlas-network.geojson"
    routes = river_routes(read_json(network_path)) if network_path.is_file() else {}
    if any(src not in ids or target["id"] not in ids or target["id"] == src for src, targets in routes.items() for target in targets):
        raise ValueError("Atlas route references an absent feature or itself")
    write_json(data / "atlas-features.geojson", {
        "type": "FeatureCollection", "atlas_version": args.version, "features": features, "photos": photos, "routes": routes,
    })
    extra_fields = sorted({key for f in features for key in f["properties"]} - set(FIELDS) - {"photos", "aliases"})
    with (data / "atlas-records.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=["atlas_version", *FIELDS, *extra_fields], extrasaction="ignore", lineterminator="\n")
        writer.writeheader()
        writer.writerows({"atlas_version": args.version, **f["properties"]} for f in features)
    series = water_series(data, features, release["version"])
    for path in args.series:
        for site, groups in read_json(path)["sites"].items():
            if site not in ids:
                raise ValueError(f"Chart references an absent site {site}")
            series[site].extend(groups)
    series_ids = set()
    for groups in series.values():
        for group in groups:
            for record in group["records"]:
                key = (record["site_id"], group["parameter"], group["matrix"], record["record_id"])
                if key in series_ids or not valid_url(record["source_url"]):
                    raise ValueError(f"Invalid chart record {key}")
                series_ids.add(key)
                if date.fromisoformat(record["start_date"]) > date.fromisoformat(record["end_date"]):
                    raise ValueError(f"Reversed chart sampling window {key}")
    write_json(data / "atlas-series.json", {"atlas_version": args.version, "sites": series})
    coverage = defaultdict(Counter)
    for f in features:
        p = f["properties"]
        for country in (p.get("country_codes") or p.get("country") or "unspecified").split("|"):
            coverage[country][p["category"]] += 1
    files = ["atlas-features.geojson", "atlas-records.csv", "atlas-series.json"]
    if (data / "atlas-network.geojson").is_file():
        files.append("atlas-network.geojson")
    counts = dict(Counter(f["properties"]["category"] for f in features))
    manifest = {
        "version": args.version, "published_date": args.date, "monitoring_version": release["version"],
        "source_license": "Per-record and per-layer terms apply",
        "features": len(features), "positioned": sum(bool(f["geometry"]) for f in features),
        "photo_files": len({item["asset"] for items in photos.values() for item in items}),
        "route_links": sum(map(len, routes.values())),
        "river_reaches": len(read_json(network_path)["features"]) if network_path.is_file() else 0,
        "chart_locations": len(series),
        "chart_records": len(series_ids), "categories": counts, "countries": coverage,
        "files": {name: {"sha256": hashlib.sha256((data / name).read_bytes()).hexdigest()} for name in files},
    }
    (data / "atlas-release.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest, ensure_ascii=False, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("docs/data"))
    parser.add_argument("--version", default="1.0.0")
    parser.add_argument("--date", required=True)
    parser.add_argument("--wastewater", type=Path, required=True)
    parser.add_argument("--geometry", nargs="+", type=Path, required=True)
    parser.add_argument("--series", nargs="*", type=Path, default=[])
    build(parser.parse_args())


if __name__ == "__main__":
    main()
