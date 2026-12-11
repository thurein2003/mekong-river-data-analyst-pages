#!/usr/bin/env python3
"""Import Creative Commons Mekong fish checklist and modeled ecoregion coverage."""

import argparse
import csv
import hashlib
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path

import openpyxl
import shapefile
from shapely import make_valid, to_geojson
from shapely.geometry import shape

COWX_DOI = "https://doi.org/10.6084/m9.figshare.27034398.v1"
COWX_MD5 = "e03f69cb29693332f6ce3e734e83c241"
SUN_DOI = "https://doi.org/10.5281/zenodo.15273072"
BASIN = "Mekong–Lancang basin"
LICENSE = "CC BY 4.0"
OPEN_NAME = re.compile(r"\b(?:cf|aff|sp|spp)\.", re.IGNORECASE)
HISTORICAL = {"bagarius-bagarius", "bagarius-yarrelli", "bagarius-yarrellii"}
INVENTORY_FIELDS = (
    "species_id", "scientific_name", "english_common_name", "family", "order",
    "authority", "guild_code", "habitat", "conservation_status", "underlying_reference",
    "basin_region", "country_codes", "native_status", "source_url", "source_locator",
    "verification_status", "license",
)
RANGE_FIELDS = (
    "species_id", "region_id", "basin_region", "subbasin_count", "source_url",
    "source_locator", "verification_status", "license",
)


def species_id(name):
    folded = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", folded).strip("-")


def string(value):
    return "" if value is None else str(value).strip()


def write_csv(path, fields, records):
    with path.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(records)


def checklist(path):
    if hashlib.md5(path.read_bytes()).hexdigest() != COWX_MD5:
        raise ValueError("Checklist does not match the Figshare file fingerprint")
    workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
    sheet = workbook["MekongFishSpecies"]
    records = []
    for number, cells in enumerate(sheet.values, 1):
        order, family, name, authority, guild, iucn, reference = map(string, cells[:7])
        if number == 1 or not name:
            continue
        key = species_id(name)
        status = "Published basin checklist name"
        if OPEN_NAME.search(name) or "?" in name:
            status = "Open identification in source"
        elif key in HISTORICAL:
            status = "Historical Mekong identification under taxonomic review"
        records.append(dict(
            species_id=key, scientific_name=name, family=family, order=order,
            authority=authority, guild_code=guild, conservation_status=iucn,
            underlying_reference=reference, basin_region=BASIN,
            source_url=COWX_DOI, source_locator=f"MekongFishSpecies row {number}",
            verification_status=status, license=LICENSE,
        ))
    workbook.close()
    if len(records) != 1393 or len({row["species_id"] for row in records}) != len(records):
        raise ValueError("Unexpected checklist row count or ID collision")
    return records


def ecoregions(ecological_shape, basin_shape):
    regions = {}
    for record in shapefile.Reader(str(ecological_shape)).iterShapeRecords():
        name = record.record["ECOLOGICAL"]
        geometry = make_valid(shape(record.shape.__geo_interface__))
        regions[species_id(name)] = (name, geometry)
    mapped = {}
    for record in shapefile.Reader(str(basin_shape)).iterShapeRecords():
        subbasin = record.record["HYBAS_ID"]
        point = shape(record.shape.__geo_interface__).representative_point()
        matches = [key for key, (_, geometry) in regions.items() if geometry.covers(point)]
        if len(matches) != 1:
            raise ValueError(f"Expected one ecoregion for sub-basin {subbasin}, got {matches}")
        mapped[subbasin] = matches[0]
    return regions, mapped


def modeled_ranges(workbook_path, regions, subbasins, accepted):
    workbook = openpyxl.load_workbook(workbook_path, read_only=True, data_only=True)
    pairs = set()
    for basin_id, name, *_ in workbook["Sheet1"].iter_rows(min_row=2, values_only=True):
        if basin_id is not None and name:
            pairs.add((int(basin_id), species_id(name)))
    workbook.close()
    unknown_subbasins = {key for key, _ in pairs if key not in subbasins}
    if unknown_subbasins:
        raise ValueError(f"{len(unknown_subbasins)} source sub-basin IDs have no geometry")
    counts = Counter((key, subbasins[basin]) for basin, key in pairs if key in accepted and key not in HISTORICAL)
    return [
        dict(species_id=key, region_id=region, basin_region=regions[region][0], subbasin_count=total,
             source_url=SUN_DOI, source_locator="updated_fish_distribution.xlsx · Sheet1; HYBIS_ID × sp_name",
             verification_status="Modeled potential distribution; grouped by ecoregion", license=LICENSE)
        for (key, region), total in sorted(counts.items())
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checklist", type=Path, help="Figshare brfs_a_2401018_sm2785.xlsx")
    parser.add_argument("distribution", type=Path, help="Zenodo updated_fish_distribution.xlsx")
    parser.add_argument("shapes", type=Path, help="Zenodo extracted folder with ECOLOGICAL and MekongBasin shapefiles")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "docs" / "data")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    inventory = checklist(args.checklist)
    accepted = {row["species_id"] for row in inventory if row["verification_status"] == "Published basin checklist name"}
    geometry, ids = ecoregions(args.shapes / "ECOLOGICAL.shp", args.shapes / "MekongBasin.shp")
    ranges = modeled_ranges(args.distribution, geometry, ids, accepted)
    features = [
        dict(type="Feature",
             properties=dict(region_id=key, name=name, source_url=SUN_DOI, license=LICENSE),
             geometry=json.loads(to_geojson(value.simplify(0.035, preserve_topology=True))))
        for key, (name, value) in sorted(geometry.items())
    ]
    write_csv(args.output / "species-inventory.csv", INVENTORY_FIELDS, inventory)
    write_csv(args.output / "species-ranges.csv", RANGE_FIELDS, ranges)
    (args.output / "species-regions.geojson").write_text(
        json.dumps(dict(type="FeatureCollection", features=features), separators=(",", ":"), ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(f"{len(inventory)} checklist rows, {len(ranges)} modeled ecoregion links, {len(features)} ecoregions")


if __name__ == "__main__":
    main()
