#!/usr/bin/env python3
"""Build the Mekong DEM GeoTIFF and browser layer. Requires NumPy, rasterio and Shapely 2."""

import argparse
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from math import ceil, floor
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.features import geometry_mask
from rasterio.transform import from_origin
from rasterio.warp import reproject, transform_bounds, transform_geom
from shapely import box, union_all
from shapely.geometry import mapping, shape


DATA = Path(__file__).resolve().parents[1] / "docs" / "data"
BUCKET = "https://copernicus-dem-90m.s3.amazonaws.com"
SOURCE = "https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM"
LICENSE = "https://dataspace.copernicus.eu/sites/default/files/media/files/2025-06/copernicus_contributing_mission_data_access_v2_cop_dem_licenses.pdf#page=19"
NOTICE = "produced using Copernicus WorldDEM™-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved"
LIABILITY = "The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM™-90"
NODATA = -32768
CELL = 1000
TILE_CELLS = 300


def key_for(lat, lon):
    return f"Copernicus_DSM_COG_30_{'N' if lat >= 0 else 'S'}{abs(lat):02}_00_{'E' if lon >= 0 else 'W'}{abs(lon):03}_00_DEM"


def read_tile(cache, coordinate):
    lat, lon = coordinate
    key = key_for(lat, lon)
    path = cache / (key + ".npz")
    url = f"{BUCKET}/{key}/{key}.tif"
    if not path.exists():
        for attempt in range(3):
            try:
                with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_TIMEOUT="25", GDAL_HTTP_MAX_RETRY="2"):
                    with rasterio.open(url) as source:
                        if source.shape != (1200, 1200) or source.crs.to_epsg() != 4326:
                            raise ValueError(f"Unexpected one-degree tile grid for {key}")
                        height = source.read(1, out_shape=(TILE_CELLS, TILE_CELLS), resampling=Resampling.average, masked=True)
                        corner = [source.transform.c - lon, source.transform.f - (lat + 1)]
                break
            except rasterio.errors.RasterioIOError:
                try:
                    with urlopen(Request(url, method="HEAD"), timeout=15):
                        pass
                except HTTPError as error:
                    if error.code == 404:
                        return coordinate, None, None
                    raise
                if attempt == 2:
                    raise
        np.savez_compressed(path, height=height.filled(NODATA), corner=corner)
    with np.load(path) as saved:
        return coordinate, saved["height"], tuple(saved["corner"])


def read_mosaic(cache, coverage, workers):
    west, south, east, north = coverage.bounds
    west, south, east, north = floor(west), floor(south), ceil(east), ceil(north)
    tiles = [(lat, lon) for lat in range(south, north) for lon in range(west, east)
             if coverage.intersects(box(lon, lat, lon + 1, lat + 1))]
    mosaic = np.full(((north - south) * TILE_CELLS, (east - west) * TILE_CELLS), NODATA, dtype="float32")
    available, missing = [], []
    origin = None
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for index, ((lat, lon), raster, corner) in enumerate(pool.map(lambda pair: read_tile(cache, pair), tiles), 1):
            if raster is None:
                missing.append(key_for(lat, lon))
                continue
            if origin is None:
                origin = corner
            if not np.allclose(origin, corner, atol=1e-9):
                raise ValueError(f"Inconsistent geographic tile origin at {lat}, {lon}")
            row, col = (north - lat - 1) * TILE_CELLS, (lon - west) * TILE_CELLS
            mosaic[row:row + TILE_CELLS, col:col + TILE_CELLS] = raster
            available.append(key_for(lat, lon))
            if index % 20 == 0:
                print(f"{index}/{len(tiles)} tiles processed", flush=True)
    if origin is None:
        raise ValueError("No Copernicus elevation tiles could be read")
    return mosaic, from_origin(west + origin[0], north + origin[1], 1 / TILE_CELLS, 1 / TILE_CELLS), available, missing


def build(cache, basin, workers):
    mosaic, source_transform, available, missing = read_mosaic(cache, basin.buffer(.28), workers)
    west, south, east, north = transform_bounds("EPSG:4326", "EPSG:3857", *basin.bounds)
    west, south, east, north = floor(west / CELL) * CELL, floor(south / CELL) * CELL, ceil(east / CELL) * CELL, ceil(north / CELL) * CELL
    transform = from_origin(west, north, CELL, CELL)
    width, height = (east - west) // CELL, (north - south) // CELL
    grid = np.full((height, width), NODATA, dtype="float32")
    reproject(mosaic, grid, src_transform=source_transform, src_crs="EPSG:4326", src_nodata=NODATA,
              dst_transform=transform, dst_crs="EPSG:3857", dst_nodata=NODATA, resampling=Resampling.average)
    footprint = transform_geom("EPSG:4326", "EPSG:3857", mapping(basin))
    inside = geometry_mask([footprint], out_shape=grid.shape, transform=transform, invert=True)
    grid[~inside] = NODATA
    values = np.rint(grid).astype("int16")
    valid = values != NODATA
    if not np.count_nonzero(valid):
        raise ValueError("DEM mask has no valid cells")

    tif = DATA / "mekong-dem.tif"
    png = DATA / "mekong-dem-values.png"
    with rasterio.open(tif, "w", driver="GTiff", width=width, height=height, count=1, dtype="int16", nodata=NODATA,
                       crs="EPSG:3857", transform=transform, compress="deflate", predictor=2, tiled=True) as dataset:
        dataset.write(values, 1)
        dataset.set_band_description(1, "Digital surface elevation in metres above EGM2008")
        dataset.set_band_unit(1, "m")
        dataset.update_tags(source=SOURCE, license=LICENSE, attribution=NOTICE, notice=LIABILITY,
                            vertical_datum="EGM2008 (EPSG:3855)", resampling="Area average on a 1000 m EPSG:3857 grid")

    encoded = values.astype("int32") - NODATA
    bands = np.stack([encoded >> 8, encoded & 255, np.zeros_like(encoded), valid * 255]).astype("uint8")
    with rasterio.open(png, "w", driver="PNG", width=width, height=height, count=4, dtype="uint8", ZLEVEL=9) as dataset:
        dataset.write(bands)

    metadata = {
        "product": "Copernicus DEM GLO-90", "version": "1.0.0", "source_url": SOURCE, "license_url": LICENSE,
        "attribution": NOTICE, "notice": LIABILITY, "unit": "m", "vertical_datum": "EGM2008 (EPSG:3855)",
        "crs": "EPSG:3857", "surface": "digital surface model",
        "resampling": "Average of GLO-90 values on a 1000 m Web Mercator grid, rounded to whole metres",
        "cell_size": CELL, "bounds": [west, south, east, north], "width": width, "height": height,
        "nodata": NODATA, "valid_cells": int(valid.sum()), "missing_cells_in_mask": int(np.count_nonzero(inside & ~valid)),
        "min_m": int(values[valid].min()), "max_m": int(values[valid].max()),
        "source_tiles": available, "unavailable_tiles": missing,
        "files": {path.name: hashlib.sha256(path.read_bytes()).hexdigest() for path in (tif, png)},
    }
    (DATA / "mekong-dem.json").write_text(json.dumps(metadata, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{width} × {height} cells, {valid.sum()} valid, {metadata['missing_cells_in_mask']} missing, {len(available)} Copernicus tiles", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tile-cache", required=True, type=Path, help="Keep resampled source tiles outside docs/")
    parser.add_argument("--workers", type=int, default=12)
    parser.add_argument("--watersheds", type=Path, default=DATA / "mekong-watersheds.geojson")
    args = parser.parse_args()
    args.tile_cache.mkdir(parents=True, exist_ok=True)
    watershed = json.loads(args.watersheds.read_text(encoding="utf-8"))
    basin = union_all([shape(feature["geometry"]) for feature in watershed["features"]])
    build(args.tile_cache, basin, args.workers)
