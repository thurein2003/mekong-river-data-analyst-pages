"""Retrieve the generalized SWORD Asia hb44 geometry from the CUAHSI mirror."""

import argparse
import concurrent.futures
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

SERVICE = (
    "https://arcgis.cuahsi.org/arcgis/rest/services/SWOT/"
    "world_SWORD_reaches_mercator_v17b/FeatureServer/0/query"
)
REGION = "reach_id >= 44000000000 AND reach_id < 45000000000"
BBOX = "93.5,9.1,108.6,33.65"
BATCH_SIZE = 500
FIELDS = "reach_id,rch_id_up,rch_id_dn,river_name,reach_len,dist_out,type"


def load(parameters):
    with urlopen(f"{SERVICE}?{urlencode(parameters)}", timeout=50) as response:
        data = json.load(response)
    if data.get("error") or data.get("exceededTransferLimit"):
        raise RuntimeError(str(data)[:300])
    return data


def fetch(output):
    query = {
        "where": REGION, "geometry": BBOX, "geometryType": "esriGeometryEnvelope",
        "inSR": "4326", "spatialRel": "esriSpatialRelIntersects",
    }
    ids = sorted(load(dict(query, returnIdsOnly="true", f="json"))["objectIds"])
    ranges = [ids[index:index + BATCH_SIZE] for index in range(0, len(ids), BATCH_SIZE)]

    def get(batch):
        return load({
            "where": f"objectid >= {batch[0]} AND objectid <= {batch[-1]} AND {REGION}",
            "outFields": FIELDS, "returnGeometry": "true", "maxAllowableOffset": ".00035",
            "geometryPrecision": "6", "outSR": "4326", "f": "geojson",
        })["features"]

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        features = [feature for batch in pool.map(get, ranges) for feature in batch]
    ids_seen = {f["properties"]["reach_id"] for f in features}
    if len(ids_seen) != len(features):
        raise ValueError("Mirror retrieval returned duplicate source reach IDs")
    output.write_text(json.dumps({"type": "FeatureCollection", "features": features},
                                separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Retrieved {len(features)} regional candidates")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    fetch(parser.parse_args().output)
