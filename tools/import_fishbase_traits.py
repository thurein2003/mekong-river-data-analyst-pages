#!/usr/bin/env python3
"""Export name-matched FishBase 24.07 fields for this noncommercial catalog."""

import argparse
import csv
import html
import json
from pathlib import Path
from urllib.parse import urlencode

import duckdb

DATA = Path(__file__).resolve().parents[1] / "docs" / "data"
LICENSE = "CC BY-NC 4.0"
COUNTRIES = {
    "104": ("MM", "Burmese", "my"), "156": ("CN", "Mandarin Chinese", "zh"),
    "764": ("TH", "Thai", "th"), "418": ("LA", "Laotian", "lo"),
    "116": ("KH", "Khmer", "km"), "704": ("VN", "Vietnamese", "vi"),
}
METRICS = {
    "Length": ("max_length_cm", "MaxLengthRef"),
    "LengthFemale": ("max_female_length_cm", "MaxLengthRef"),
    "Weight": ("max_weight_g", "MaxWeightRef"),
    "LongevityWild": ("wild_longevity_years", "LongevityWildRef"),
    "LongevityCaptive": ("captive_longevity_years", "LongevityCapRef"),
}
AMBIGUOUS = {"bagarius-bagarius", "bagarius-yarrelli", "bagarius-yarrellii"}


def read_csv(file):
    with file.open(newline="", encoding="utf-8") as stream:
        return list(csv.DictReader(stream))


def write_csv(file, headers, rows):
    with file.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=headers, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def fetch_rows(connection, path):
    result = connection.execute("SELECT * FROM read_parquet(?)", [str(path)])
    headers = [col[0] for col in result.description]
    for values in result.fetchall():
        yield dict(zip(headers, values))


def convert(species_path, vernacular_path):
    inventory = read_csv(DATA / "species-inventory.csv")
    profiles = json.loads((DATA / "species-profiles.json").read_text(encoding="utf-8"))
    exact = {row["scientific_name"].casefold(): row["species_id"] for row in inventory
             if row["verification_status"] == "Published basin checklist name"}
    for key, profile in profiles.items():
        exact[profile["scientificName"].casefold()] = key

    connection = duckdb.connect()
    species = []
    matched = {}
    for record in fetch_rows(connection, species_path):
        scientific = f"{record['Genus']} {record['Species']}".casefold()
        key = exact.get(scientific)
        if not key or key in AMBIGUOUS:
            continue
        code = record["SpecCode"]
        if code in matched:
            raise ValueError(f"Duplicate FishBase species ID {code}")
        matched[code] = key
        habitats = [name for name, field in [("freshwater", "Fresh"), ("brackish", "Brack"), ("marine", "Saltwater")] if record[field] == 1]
        fields = dict(
            species_id=key, fishbase_id=code, common_name=record["FBname"] or "",
            habitat_types="|".join(habitats), position=record["DemersPelag"] or "",
            max_length_type=record["LTypeMaxM"], max_female_length_type=record["LTypeMaxF"],
            main_ref_no=record["SpeciesRefNo"], source_url=f"https://fishbase.se/summary/{code}",
            license=LICENSE,
        )
        if record["DepthRangeShallow"] is not None and record["DepthRangeDeep"] is not None:
            if record["DepthRangeRef"] and 0 <= record["DepthRangeShallow"] <= record["DepthRangeDeep"]:
                fields.update(depth_min_m=record["DepthRangeShallow"], depth_max_m=record["DepthRangeDeep"],
                              depth_ref_no=record["DepthRangeRef"])
        for column, (target, reference) in METRICS.items():
            value = record[column]
            if value is not None and value > 0 and record[reference]:
                fields[target] = format(value, ".6g")
                fields[f"{target}_ref_no"] = record[reference]
        species.append(fields)

    languages = []
    unique = set()
    source = connection.execute(
        """SELECT SpecCode, StockCode, C_Code, Language, UnicodeText, ComName, ComNamesRefNo, autoctr
           FROM read_parquet(?)
           WHERE C_Code IN ('104','156','764','418','116','704')
             AND coalesce(Misspelling,0) = 0 AND coalesce(Plural,0) = 0
           ORDER BY C_Code, SpecCode, autoctr""",
        [str(vernacular_path)],
    )
    for code, stock, ccode, language, original, name, reference, record_id in source.fetchall():
        country, accepted, locale = COUNTRIES[ccode]
        if code not in matched or language != accepted or not reference:
            continue
        original_name = html.unescape(original or name or "").strip()
        if not original_name or "<" in original_name or (matched[code], country, original_name) in unique:
            continue
        unique.add((matched[code], country, original_name))
        languages.append(dict(
            species_id=matched[code], country_code=country, language=locale, name=original_name,
            source_url=f"https://fishbase.se/ComNames/CommonNamesList.php?{urlencode({'ID': code, 'StockCode': stock})}",
            fishbase_name_id=record_id, fishbase_ref_no=reference, license=LICENSE,
        ))
    connection.close()
    fields = (
        "species_id","fishbase_id","common_name","habitat_types","position","max_length_cm","max_length_type",
        "max_length_cm_ref_no","max_female_length_cm","max_female_length_type","max_female_length_cm_ref_no",
        "max_weight_g","max_weight_g_ref_no","wild_longevity_years","wild_longevity_years_ref_no",
        "captive_longevity_years","captive_longevity_years_ref_no","depth_min_m","depth_max_m","depth_ref_no",
        "main_ref_no","source_url","license",
    )
    write_csv(DATA / "species-fishbase.csv", fields, sorted(species, key=lambda row: row["species_id"]))
    write_csv(DATA / "species-fishbase-names.csv",
              ("species_id","country_code","language","name","source_url","fishbase_name_id","fishbase_ref_no","license"), languages)
    print(f"{len(species)} matching FishBase species and {len(languages)} linked common names")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("species", type=Path)
    parser.add_argument("vernacular", type=Path)
    args = parser.parse_args()
    convert(args.species, args.vernacular)
