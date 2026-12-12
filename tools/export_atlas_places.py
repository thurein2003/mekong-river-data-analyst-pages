"""Publish populated places whose GeoNames points fall inside the mapped basin."""

import argparse
import json
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

from shapely.geometry import Point, shape
from shapely.prepared import prep


COUNTRIES = {"CN", "MM", "TH", "LA", "KH", "VN"}
SCRIPTS = {"CN": (0x4E00, 0x9FFF), "MM": (0x1000, 0x109F), "TH": (0x0E00, 0x0E7F),
           "LA": (0x0E80, 0x0EFF), "KH": (0x1780, 0x17FF)}


def local_name(name, aliases, country):
    if country not in SCRIPTS:
        return name
    lower, upper = SCRIPTS[country]
    return next((name for name in [name, *aliases] if any(lower <= ord(char) <= upper for char in name)), "")


def administrative_names(path):
    names = {}
    with path.open(encoding="utf-8") as stream:
        for line in stream:
            code, name, _, _ = line.rstrip("\r\n").split("\t")
            names[code] = name
    return names


def export(archive, admin1_path, admin2_path, boundary, output, retrieved):
    features = json.loads(boundary.read_text(encoding="utf-8"))["features"]
    basin = prep(shape(next(feature["geometry"] for feature in features if feature["properties"]["layer"] == "basin")))
    provinces, districts = administrative_names(admin1_path), administrative_names(admin2_path)
    publication = []
    with ZipFile(archive) as package, package.open("cities500.txt") as stream:
        for line in stream:
            (geoname_id, name, ascii_name, alternatives, lat, lon, category, code, country, _, admin1, admin2,
             _, _, population, _, _, _, modified) = line.decode("utf-8").rstrip("\r\n").split("\t")
            if country not in COUNTRIES or category != "P":
                continue
            coordinates = [float(lon), float(lat)]
            if not basin.covers(Point(coordinates)):
                continue
            aliases = list(dict.fromkeys(alternative for alternative in alternatives.split(",") if alternative and alternative != name))
            aliases = ([ascii_name] if ascii_name != name else []) + aliases
            identity = f"geonames-{geoname_id}"
            publication.append({
                "type": "Feature", "id": identity, "geometry": {"type": "Point", "coordinates": coordinates},
                "properties": {
                    "id": identity, "name": name, "local_name": local_name(name, aliases, country),
                    "aliases": aliases, "category": "place", "country": country,
                    "admin1_code": admin1, "admin2_code": admin2, "population_as_reported": population,
                    "province": provinces.get(f"{country}.{admin1}", ""),
                    "district": districts.get(f"{country}.{admin1}.{admin2}", ""),
                    "subtype": code, "watershed": "Mekong",
                    "coordinate_accuracy": "GeoNames populated-place reference point",
                    "source_url": f"https://www.geonames.org/{geoname_id}/",
                    "source_locator": f"cities500.txt · GeoNames ID {geoname_id}",
                    "source_license": "CC BY 4.0", "source_attribution": "GeoNames",
                    "source_last_updated": modified, "evidence_status": "Published gazetteer location",
                },
            })
    publication.sort(key=lambda feature: feature["id"])
    if not publication or len({feature["id"] for feature in publication}) != len(publication):
        raise ValueError("GeoNames export is empty or has duplicate IDs")
    collection = {"type": "FeatureCollection", "version": "1.1.0", "retrieved_on": retrieved,
                  "source_url": "https://download.geonames.org/export/dump/cities500.zip",
                  "source_sha256": sha256(archive.read_bytes()).hexdigest(),
                  "administrative_sources": {
                      "https://download.geonames.org/export/dump/admin1CodesASCII.txt": sha256(admin1_path.read_bytes()).hexdigest(),
                      "https://download.geonames.org/export/dump/admin2Codes.txt": sha256(admin2_path.read_bytes()).hexdigest(),
                  }, "features": publication}
    output.write_text(json.dumps(collection, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(publication)} published populated places")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--admin1", type=Path, required=True)
    parser.add_argument("--admin2", type=Path, required=True)
    parser.add_argument("--boundary", type=Path, default=Path("docs/data/map-boundaries.json"))
    parser.add_argument("--output", type=Path, default=Path("docs/data/atlas-places.geojson"))
    parser.add_argument("--retrieved", required=True)
    args = parser.parse_args()
    export(args.archive, args.admin1, args.admin2, args.boundary, args.output, args.retrieved)
