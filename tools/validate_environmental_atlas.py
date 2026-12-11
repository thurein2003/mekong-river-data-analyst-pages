"""Check atlas coverage, publisher joins, and the published release checksums."""

import argparse
import csv
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path

from shapely.geometry import Point, shape


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def rows(path):
    with path.open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def validate(data):
    manifest = read(data / "atlas-release.json")
    for release in (manifest, read(data / "release.json"), read(data / "species-release.json")):
        for key, expected in release["files"].items():
            path = data / expected.get("file", key)
            assert sha256(path.read_bytes()).hexdigest() == expected["sha256"], path

    atlas = read(data / "atlas-features.geojson")
    features = {feature["id"]: feature for feature in atlas["features"]}
    table = rows(data / "atlas-records.csv")
    assert len(features) == len(atlas["features"]) == len(table) == manifest["features"]
    assert set(features) == {row["id"] for row in table}
    for row in table:
        feature = features[row["id"]]
        geometry = feature["geometry"]
        assert feature["properties"]["source_url"] == row["source_url"], row["id"]
        assert row["atlas_version"] == manifest["version"]
        if row["category"] == "agriculture":
            samples = int(row["cropland_sample_count"])
            total = int(row["land_cover_sample_count"])
            assert 25 <= total and 0 <= samples <= total and geometry
            assert abs(float(row["cropland_sample_fraction"]) - samples / total) <= .000001
        if geometry:
            assert shape(geometry).is_valid, row["id"]
            if row["longitude"] and row["latitude"]:
                # Reservoir positions are rounded representatives of a published polygon.
                point = Point(float(row["longitude"]), float(row["latitude"]))
                assert shape(geometry).distance(point) <= .000012, row["id"]
        else:
            assert not row["latitude"] and not row["longitude"], row["id"]
    assert sum(bool(f["geometry"]) for f in features.values()) == manifest["positioned"]
    assert Counter(row["category"] for row in table) == manifest["categories"]
    for photo in (photo for photos in atlas["photos"].values() for photo in photos):
        assert photo["license_url"] and photo["photographer"] and (data.parent / photo["asset"]).is_file()

    network = read(data / "atlas-network.geojson")
    reaches = {f["properties"]["id"]: f["properties"] for f in network["features"]}
    assert len(reaches) == len(network["features"]) == manifest["river_reaches"]
    assert set(network["stationLinks"]) | set(network["facilityLinks"]) <= set(features)
    for reach in reaches.values():
        for next_id in reach["routeNextIds"]:
            assert next_id in reach["nextIds"] and next_id in reaches
            assert reach["direction"] == reaches[next_id]["direction"] == "upstream_to_downstream"
    ordered_routes = {}
    for source, links in atlas["routes"].items():
        assert source in features
        for relation in links:
            destination = relation["id"]
            assert destination in features and source != destination
            path = relation["path"]
            assert len(set(path)) == len(path)
            assert all(b in reaches[a]["routeNextIds"] for a, b in zip(path, path[1:]))
            ordered_routes[source, destination] = relation
    assert len(ordered_routes) == manifest["route_links"]
    for (source, destination), relation in ordered_routes.items():
        reverse = ordered_routes[destination, source]
        assert reverse["path"] == relation["path"] and reverse["direction"] != relation["direction"]

    environmental = {row["release_record_id"]: row for row in rows(data / "environmental.csv")}
    series = read(data / "atlas-series.json")["sites"]
    assert len(series) == manifest["chart_locations"] and set(series) <= set(features)
    chart_records = 0
    for site, groups in series.items():
        for group in groups:
            chart_records += len(group["records"])
            for row in group["records"]:
                assert row["site_id"] == site and row["start_date"] <= row["end_date"]
                if row["record_id"] in environmental:
                    original = environmental[row["record_id"]]
                    assert row["original_result"] == original["result_as_reported"]
                    assert row["original_unit"] == original["unit_as_reported"]
                    assert row["qualifier"] == original["qualifier"]
                    assert row["source_url"] == (original["primary_source_url"] or original["source_url"])
    assert chart_records == manifest["chart_records"]
    assert sum(r["qualifier"] == "<" for g in series["th-epo01-nk02"] if g["parameter"] == "arsenic" for r in g["records"]) == 8
    print(f"Atlas v{manifest['version']}: {len(table)} unique location records, {len(reaches)} reaches, "
          f"{len(ordered_routes)} directional links and {chart_records} source-linked chart records verified.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path, nargs="?", default=Path("docs/data"))
    validate(parser.parse_args().data)
