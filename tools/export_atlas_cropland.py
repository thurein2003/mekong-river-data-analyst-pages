"""Sample ESA WorldCover 2021 COGs and aggregate class 40 into half-degree cells."""

import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from math import floor
from pathlib import Path

import numpy as np
import rasterio
from rasterio.enums import Resampling
from shapely import contains_xy, set_precision
from shapely.geometry import box, mapping, shape

PIXELS = 300
CELLS = 6
BAND = PIXELS // CELLS
CC_BY = "https://creativecommons.org/licenses/by/4.0/"
BASE = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"


def sample_tile(origin, basin, countries, checked):
    x, y = origin
    tile = f"N{y:02}E{x:03}"
    name = f"ESA_WorldCover_10m_2021_v200_{tile}_Map.tif"
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_TIMEOUT="18", GDAL_HTTP_MAX_RETRY="2"):
        with rasterio.open(BASE + name) as raster:
            if raster.crs.to_epsg() != 4326 or not np.allclose(raster.bounds, (x, y, x + 3, y + 3)):
                raise ValueError(f"Unexpected WorldCover tile bounds: {tile}")
            land = raster.read(1, out_shape=(PIXELS, PIXELS), resampling=Resampling.nearest)
    xs, ys = np.meshgrid(x + (np.arange(PIXELS) + .5) / 100, y + 3 - (np.arange(PIXELS) + .5) / 100)
    distinct = np.isin(land, [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100])
    within = contains_xy(basin, xs, ys) & distinct
    features = []
    for code, country in countries.items():
        valid = within & contains_xy(country, xs, ys)
        for row in range(CELLS):
            for col in range(CELLS):
                window = np.s_[row*BAND:(row+1)*BAND, col*BAND:(col+1)*BAND]
                total = int(np.count_nonzero(valid[window]))
                if total < 25:
                    continue
                samples = int(np.count_nonzero(valid[window] & (land[window] == 40)))
                west, north = x + col / 2, y + 3 - row / 2
                geom = set_precision(box(west, north - .5, west + .5, north).intersection(basin).intersection(country), .00001)
                if geom.geom_type not in ("Polygon", "MultiPolygon") or not geom.area:
                    continue
                id_ = f"worldcover-2021-{code.lower()}-{west:g}-{north-.5:g}"
                features.append({
                    "type": "Feature", "id": id_, "geometry": mapping(geom),
                    "properties": {
                        "id": id_, "name": f"Cropland grid · {west:g}°E, {north-.5:g}°N",
                        "local_name": "", "category": "agriculture", "subtype": "Cropland sample share",
                        "country": code, "coordinate_accuracy": "Half-degree grid clipped to generalized country and basin boundaries",
                        "watershed": "Mekong", "reported_date": "2021", "date_precision": "year",
                        "description": "Source class 40 among equally spaced sampled land-cover cells. Values represent sample fractions.",
                        "environmental_findings": "", "evidence_status": "Satellite-derived land-cover classification",
                        "original_tile": name, "source_class": 40, "cropland_sample_count": samples,
                        "land_cover_sample_count": total, "cropland_sample_fraction": round(samples / total, 6),
                        "source_url": "https://doi.org/10.5281/zenodo.7254221",
                        "source_locator": f"{name}; class 40; 0.01-degree sample spacing",
                        "source_asset_url": BASE + name, "source_id": "esa-worldcover-2021",
                        "source_license": "CC BY 4.0", "source_license_url": CC_BY,
                        "last_updated": checked,
                    },
                })
    print(tile, len(features), flush=True)
    return features


def export(boundaries, output, checked):
    layer = json.loads(boundaries.read_text(encoding="utf-8"))["features"]
    basin = shape(next(f["geometry"] for f in layer if f["properties"]["layer"] == "basin"))
    countries = {f["properties"]["country_code"]: shape(f["geometry"])
                 for f in layer if f["properties"]["layer"] == "country"}
    minx, miny, maxx, maxy = basin.bounds
    tiles = [(x, y) for x in range(floor(minx / 3) * 3, floor(maxx / 3) * 3 + 1, 3)
             for y in range(floor(miny / 3) * 3, floor(maxy / 3) * 3 + 1, 3)
             if box(x, y, x + 3, y + 3).intersects(basin)]
    with ThreadPoolExecutor(max_workers=5) as pool:
        features = [row for group in pool.map(lambda tile: sample_tile(tile, basin, countries, checked), tiles) for row in group]
    output.write_text(json.dumps({"type": "FeatureCollection", "features": features},
                                ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(features)} generalized country/cell records from {len(tiles)} ESA tiles")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("boundaries", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--date", required=True)
    args = parser.parse_args()
    export(args.boundaries, args.output, args.date)
