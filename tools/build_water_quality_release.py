"""Project independently reviewed water data and activity geography for the public atlas."""

import argparse
import csv
import json
import re
from collections import Counter
from datetime import date, datetime
from decimal import Decimal
from hashlib import sha256
from pathlib import Path

from shapely import force_2d, make_valid
from shapely.geometry import mapping, shape

VERSION = "1.0.0"
CHECKED = "2026-12-12"
PCD_URL = "https://epo09.pcd.go.th/th/news/detail/194560"
PCD_IMAGE = "https://epo09.pcd.go.th/upload/161nw/real/pic-202602121796177223596-202602121796177298948.png"
PCD_IMAGE_SHA256 = "6e40c7026759595d18b08a3965bc7b715de0decc2765a916a3d362c1056a0cce"
S4_URL = "https://doi.org/10.23708/EWOYNK"
RAIN_URL = "https://doi.org/10.23708/4GTSHN"
SEZ_URL = "https://data.opendevelopmentmekong.net/en/dataset/specialeconomiczoneincambodia20062014"
CC_BY = "https://creativecommons.org/licenses/by/4.0/"
S4 = "la-ird-s4"
CZO = "M-TROPICS CZO, IRD, INSU and OMP"
S4_FIELDS = {
    "T": ("water_temperature", "°C"), "EC": ("specific_conductance_at_25c", "µS/cm"),
    "DOpercent": ("dissolved_oxygen_saturation", "%"), "DO": ("dissolved_oxygen", "mg/L"),
    "pH": ("ph", "1"), "ORP": ("oxidation_reduction_potential", "mV"),
    "Turbidity": ("turbidity", "NTU"), "TSS": ("total_suspended_sediment", "g/L"),
    "E-coli_4dilutions": ("e_coli", "MPN/100 mL"),
}
EMPTY = {"", "-", "not found", "n/a", "na", "null"}


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def rows(path, delimiter=","):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream, delimiter=delimiter))


def output_csv(path, values, names=None):
    names = names or list(dict.fromkeys(key for row in values for key in row))
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=names, lineterminator="\n")
        writer.writeheader()
        writer.writerows(values)


def output_json(path, payload):
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def feature(id_, name, category, country, source_url, source_locator, geometry=None, **properties):
    return {
        "type": "Feature", "id": id_, "geometry": geometry,
        "properties": {"id": id_, "name": name, "category": category, "country": country,
                       "source_url": source_url, "source_locator": source_locator, "last_updated": CHECKED,
                       **properties},
    }


def measurement(id_, site, name, country, river, material, date0, date1, precision,
                raw_parameter, parameter, original, unit, source_id, url, locator, **extra):
    qualifier = "<" if original.startswith("<") else "="
    numeric = Decimal(original.removeprefix("<"))
    if not numeric.is_finite() or date.fromisoformat(date0) > date.fromisoformat(date1):
        raise ValueError(id_)
    original_unit = extra.pop("original_unit", unit)
    return dict(
        release_record_id=id_, record_id=id_, site_id=site, site_name=name, sample_id=extra.pop("sample_id", id_),
        location_country_code=country, river_name=river, matrix=material,
        sample_date=date0 if precision == "day" else "", sampling_start_date=date0, sampling_end_date=date1,
        date_precision=precision, analyte_as_reported=raw_parameter, analyte_normalized=parameter,
        result_as_reported=original, qualifier=qualifier, value_numeric=str(numeric) if qualifier == "=" else "",
        reporting_limit=str(numeric) if qualifier == "<" else "", unit_as_reported=original_unit, unit_normalized=unit,
        source_id=source_id, source_url=url, source_locator=locator, dataset_version="water-extension-v" + VERSION,
        evidence_status="Verified measurement", **extra,
    )


def office9(review, image):
    if sha256(image.read_bytes()).hexdigest() != PCD_IMAGE_SHA256:
        raise ValueError("Office 9 image differs from the visually reviewed original")
    features, measures = [], []
    for row in review["office9"]:
        code = row["station"]
        ident = "th-epo09-" + code.lower()
        locator = f"Report image, surface water, arsenic, station {code}, rightmost column (Nov 2026)"
        position = row.get("coordinates")
        properties = {
            "station_code": code, "site_id": ident, "local_name": row.get("local_name", code),
            "province": row["province"], "local_admin_name": row["province_th"],
            "river": "Mekong", "watershed": "Mekong", "sample_matrices": "surface_water",
            "reported_date": "2026-11-09 – 2026-11-12",
            "evidence_status": "Verified measurement",
            "coordinate_accuracy": "Published agency station registry; positional uncertainty unspecified" if position
                else "Station shown on the report map; exact coordinates not verified",
            "description": f"Office 9 reported arsenic {row['reported']} mg/L in the 9–12 November 2026 round.",
            "source_id": "office9-nov-2026", "source_license": "Transcribed monitoring facts with attribution",
            "original_image_url": PCD_IMAGE, "publication_date": "2026-12-02",
        }
        if position:
            properties.update(location_reference_url=row["coordinate_source"], location_reference_locator=row["coordinate_locator"])
        features.append(feature(ident, code, "station", "TH", PCD_URL, locator,
                                {"type": "Point", "coordinates": position} if position else None, **properties))
        measures.append(measurement(ident + "-202611-arsenic", ident, code, "TH", "Mekong", "surface_water",
                                    "2026-11-09", "2026-11-12", "interval", "\u0e2a\u0e32\u0e23\u0e2b\u0e19\u0e39", "arsenic", row["reported"],
                                    "mg/L", "office9-nov-2026", PCD_URL, locator,
                                    original_unit="\u0e21\u0e01./\u0e25.", analyte_source_language="th", station_province=row["province_th"],
                                    publication_date="2026-12-02", original_image_url=PCD_IMAGE,
                                    date_as_reported="November 2026 monitoring round; exact day unavailable",
                                    record_grain="station_sample", reuse_attribution="Thailand PCD Environment and Pollution Control Office 9"))
    return features, measures


def houay_pano(s4_path, rain_path):
    source = rows(s4_path, "\t")
    positions = {(item["LONG"], item["LAT"], item["Outlet"], item["River"]) for item in source}
    if len(positions) != 1:
        raise ValueError("Unexpected Houay Pano station name or coordinates")
    longitude, latitude, station, river = next(iter(positions))
    if station != "S4" or river != "Houay Pano":
        raise ValueError("Unexpected S4 metadata")
    features = [
        feature(S4, "S4 · Houay Pano outlet", "station", "LA", S4_URL,
                "Data file 9230, Outlet / LAT / LONG columns; dataset geographic metadata",
                {"type": "Point", "coordinates": [float(longitude), float(latitude)]},
                site_id=S4, station_code="S4", village="Ban Laksip", province="Luang Prabang",
                river="Houay Pano", watershed="Mekong", sample_matrices="surface_water",
                coordinate_accuracy="Publisher station coordinates; accuracy not reported",
                description="Field and laboratory sampling at the outlet of the Houay Pano catchment.",
                evidence_status="Verified measurement", source_id="ird-s4", source_license="CC BY 4.0", source_attribution=CZO,
                related_study_url="https://doi.org/10.5194/essd-14-2883-2022",
                related_study_title="Boithias et al. (2022), Mekong E. coli and physicochemistry"),
    ]
    water, rain = [], []
    seen = set()
    for line, item in enumerate(source, 2):
        when = datetime.strptime(item["Date"], "%m/%d/%Y").date().isoformat()
        sample = item["Date_Time"]
        for raw, (parameter, unit) in S4_FIELDS.items():
            original = item[raw].strip()
            if original.casefold() in EMPTY:
                continue
            key = (sample, parameter, original)
            if key in seen:
                continue
            seen.add(key)
            locator = f"Data file 9230, row {line}, {raw}"
            water.append(measurement(f"{S4}-{line}-{parameter}", S4, "S4 · Houay Pano outlet", "LA", "Houay Pano",
                                     "surface_water", when, when, "day", raw, parameter, original, unit, "ird-s4",
                                     S4_URL, locator, date_as_reported=sample, sample_id=f"{S4}-{line}",
                                     record_grain="station_sample", reuse_license="CC BY 4.0", reuse_attribution=CZO))
    seen_dates = set()
    for line, item in enumerate(rows(rain_path, "\t"), 2):
        original = item["Rainfall (mm)"].strip()
        if original.casefold() in EMPTY:
            continue
        when = datetime.strptime(item["Date"], "%d/%m/%Y").date().isoformat()
        if when in seen_dates or Decimal(original) < 0:
            raise ValueError(f"Invalid rainfall row {line}")
        seen_dates.add(when)
        rain.append(measurement("houay-pano-rain-" + when, "houay-pano-rain", "Houay Pano catchment", "LA", "Houay Pano",
                                "precipitation", when, when, "day", "Rainfall (mm)", "rainfall", original, "mm", "ird-rain",
                                RAIN_URL, f"Data file 44079, row {line}; daily rainfall (mm)", paired_site_id=S4,
                                record_grain="daily_catchment_rainfall", reuse_license="CC BY 4.0", reuse_attribution=CZO))
    return features, water, rain


def clean(value):
    return "" if value is None or str(value).strip().casefold() in EMPTY else str(value).strip()


def economic_zones(cache, boundary):
    layers = [load(cache / name)["features"] for name in ("sez-points.json", "sez-areas.json", "sez-kh.json")]
    native = {str(item["properties"]["map_id"]): item["properties"]["name"] for item in layers[2] if item["properties"]["map_id"]}
    points = {str(item["properties"]["map_id"]): item for item in layers[0] if item["properties"]["map_id"]}
    by_id = {}
    for items in layers[:2]:
        for item in items:
            p = item["properties"]
            id_ = clean(p["map_id"])
            if not id_ or not clean(p["name"]) or not item.get("geometry"):
                continue
            geometry = make_valid(force_2d(shape(item["geometry"])))
            # Keep publisher points or complete documented zones whose representative location is in the basin.
            if not boundary.covers(geometry.representative_point()):
                continue
            props = {**points.get(id_, {}).get("properties", {}), **{k: v for k, v in p.items() if clean(v)}}
            exact = geometry.geom_type == "Point"
            locator = f"ODC {'point' if exact else 'polygon'} WFS, map_id {id_}; " + clean(props.get("reference"))
            by_id[id_] = feature(
                "odc-sez-" + id_, props["name"], "industry", "KH", SEZ_URL, locator, mapping(geometry),
                subtype="Special economic zone", province=clean(props.get("province")), district=clean(props.get("district")),
                commune=clean(props.get("commune")), local_name=native.get(id_, ""), watershed="Mekong",
                reported_date=clean(props.get("date_cdc")), date_role="approval",
                source_last_updated=clean(props.get("last_updat")), operational_status=clean(props.get("cur_status")),
                coordinate_accuracy="Publisher mapped zone point" if exact else "Publisher mapped zone outline",
                description="Zone listed in the ODC inventory. Facility operation and discharge require separate evidence.",
                evidence_status="Published facility inventory", source_id="odc-sez", source_license="CC BY-SA (publisher data package)",
                source_attribution="Open Development Cambodia, Government of Cambodia and Stimson sources cited in the inventory",
            )
    return list(by_id.values())



def aquaculture(cache, boundary):
    url = "https://data.opendevelopmentmekong.net/dataset/map-fish-production"
    published = load(cache / "kh-aquaculture.json")
    if not published.get("crs", {}).get("properties", {}).get("name", "").endswith("4326"):
        raise ValueError("Request aquaculture geometry in EPSG:4326")
    for item in published["features"]:
        source = item["properties"]
        area = make_valid(force_2d(shape(item["geometry"])))
        value = clean(source.get("aq_pro"))
        if not value or not boundary.covers(area.representative_point()):
            continue
        if Decimal(value) < 0:
            raise ValueError(f"Invalid production {item['id']}")
        province = source["province"]
        yield feature(
            "odc-aqua-2011-" + source["map_id"], province + " aquaculture production", "aquaculture", "KH",
            url, f"ODCambodia:Map_fish_production; map_id {source['map_id']}; Aq_Pro",
            mapping(area.simplify(.003, preserve_topology=True)), subtype="Provincial aquaculture production",
            province=province, reported_date="2011", watershed="Mekong comparison provinces",
            production_as_reported=value, production_unit="t",
            coordinate_accuracy="Historical province reporting polygon, simplified for map display",
            description="Production total for the whole reporting province in 2011. No farm-level coordinates are in this layer.",
            evidence_status="Published regional summary", source_id="odc-aquaculture",
            source_license="CC BY 4.0", source_attribution="Cambodia Fisheries Administration; Save Cambodia’s Wildlife; Open Development Cambodia",
        )


def build(args):
    data = args.output
    review = load(args.review)
    basin = shape(next(item["geometry"] for item in load(data / "map-boundaries.json")["features"] if item["properties"]["layer"] == "basin"))
    pcd, pcd_values = office9(review, args.cache / "office9-nov.png")
    laos, s4_values, rain = houay_pano(args.cache / "s4.tsv", args.cache / "rain.tsv")
    extras = [feature(item["id"], item["name"], item["category"], item["country"],
                      item["source_url"], item["source_locator"], item.get("geometry"), **item["properties"])
              for item in review["activities"]]
    locations = sorted([*pcd, *laos, *economic_zones(args.cache, basin), *aquaculture(args.cache, basin), *extras], key=lambda item: item["id"])
    measurements = [*pcd_values, *s4_values]
    sediment_sites = sorted({row["site_id"] for row in rows(data / "environmental.csv") if row["matrix"] == "sediment"})
    output_json(data / "water-features.geojson", {"type": "FeatureCollection", "version": VERSION,
                "sediment_station_ids": sediment_sites, "features": locations})
    geography_table = []
    for item in locations:
        lon, lat = item["geometry"]["coordinates"] if (item["geometry"] or {}).get("type") == "Point" else ("", "")
        geography_table.append({**item["properties"], "longitude": lon, "latitude": lat,
                                "geometry_type": (item["geometry"] or {}).get("type", ""), "water_extension_version": VERSION})
    output_csv(data / "water-features.csv", geography_table)
    output_csv(data / "water-measurements.csv", measurements)
    output_csv(data / "water-hydrology.csv", rain)
    files = {}
    for filename, batch in [("water-features.geojson", locations), ("water-features.csv", geography_table),
                            ("water-measurements.csv", measurements), ("water-hydrology.csv", rain)]:
        files[filename] = {"rows": len(batch), "sha256": sha256((data / filename).read_bytes()).hexdigest()}
    rain_dates = {item["sample_date"] for item in rain}
    paired = sum(row["source_id"] == "ird-s4" and row["sample_date"] in rain_dates for row in measurements)
    manifest = {
        "version": VERSION, "reviewed_on": CHECKED, "monitoring_version": load(data / "release.json")["version"],
        "atlas_version": load(data / "atlas-release.json")["version"], "files": files,
        "located_features": sum(bool(item["geometry"]) for item in locations),
        "activities": dict(Counter(item["properties"]["category"] for item in locations)),
        "measurements_by_source": dict(Counter(row["source_id"] for row in measurements)),
        "location_countries": dict(Counter(item["properties"]["country"] for item in locations)),
        "measurement_countries": dict(Counter(row["location_country_code"] for row in measurements)),
        "hydrology_countries": dict(Counter(row["location_country_code"] for row in rain)),
        "same_day_candidate_pairs": paired,
    }
    output_json(data / "water-release.json", manifest)
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--review", type=Path, default=Path("tools/water-review.json"))
    parser.add_argument("--output", type=Path, default=Path("docs/data"))
    build(parser.parse_args())
