"""Export the small, primary-verified NK02 series used by the fish evidence chart."""

import argparse
import csv
from pathlib import Path


def export(source, destination):
    with source.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        fields = reader.fieldnames
        rows = [
            row for row in reader
            if row["site_id"] == "th-epo01-nk02"
            and row["matrix"] == "surface_water"
            and row["analyte_normalized"] == "arsenic"
            and row["unit_normalized"] == "mg/L"
            and row["source_id"] == "zenodo-pcd"
            and row["primary_verification_status"] == "matched_primary_monitoring_table"
            and row["sampling_start_date"] and row["sampling_end_date"]
            and (row["value_numeric"] or row["reporting_limit"])
        ]
    rows.sort(key=lambda row: row["sampling_start_date"])
    with destination.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    print(f"{len(rows)} primary-verified arsenic records for NK02")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", nargs="?", type=Path, default=Path("docs/data"))
    paths = parser.parse_args().directory
    export(paths / "environmental.csv", paths / "pathology-water.csv")
