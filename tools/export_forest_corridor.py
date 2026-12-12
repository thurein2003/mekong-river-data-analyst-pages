#!/usr/bin/env python3
"""Build the forest map's 500-mile corridor from the published atlas centerline.

Run from the Pages checkout with pyproj and Shapely 2 installed.
"""

import json
from math import ceil
from pathlib import Path

from pyproj import Geod
from shapely import get_parts, set_precision, union_all
from shapely.geometry import Polygon, mapping, shape


DATA = Path(__file__).resolve().parents[1] / "docs" / "data"
GEOD = Geod(ellps="WGS84")
MILES = 500
RADIUS = MILES * 1609.344
BEARINGS = list(range(0, 360, 3))


def sample_line(line):
    vertices = list(line.coords)
    for start, end in zip(vertices, vertices[1:]):
        yield start
        _, _, distance = GEOD.inv(*start, *end)
        count = ceil(distance / 20_000) - 1
        if count > 0:
            yield from GEOD.npts(*start, *end, count)
    yield vertices[-1]


def circle(lon, lat):
    size = len(BEARINGS)
    x, y, _ = GEOD.fwd([lon] * size, [lat] * size, BEARINGS, [RADIUS] * size)
    return Polygon(zip(x, y))


def build(boundaries):
    mainstem = [feature for feature in boundaries["features"] if feature["properties"].get("river_type") == "mainstem"]
    if not mainstem:
        raise ValueError("Mekong main channel is unavailable")

    lines = [line for feature in mainstem for line in get_parts(shape(feature["geometry"]))]
    sampled = {position for line in lines for position in sample_line(line)}
    corridor = union_all([circle(*position) for position in sorted(sampled)])
    corridor = set_precision(corridor.simplify(0.006, preserve_topology=True), 0.00001)
    if not corridor.is_valid or not all(corridor.covers(line) for line in lines):
        raise ValueError("Corridor must be valid and contain the mapped main channel")

    return {
        "type": "Feature",
        "properties": {
            "name": "Mekong–Lancang river corridor",
            "buffer_miles": MILES,
            "buffer_meters": RADIUS,
            "method": "Union of WGS84 geodesic circles around the generalized main channel, sampled at intervals of up to 20 km",
            "source_url": mainstem[0]["properties"]["source_url"],
        },
        "geometry": mapping(corridor),
    }


if __name__ == "__main__":
    boundaries = json.loads((DATA / "map-boundaries.json").read_text(encoding="utf-8"))
    corridor = build(boundaries)
    (DATA / "forest-corridor.geojson").write_text(
        json.dumps(corridor, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
