"""Download the GBIF queries used by the Loricariidae public release."""

import argparse
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from build_loricariid_release import ASIA, MATCH


def fetch(destination):
    destination.mkdir(parents=True, exist_ok=True)
    for name, (_, native, _) in MATCH.items():
        for country in sorted(ASIA | native):
            path = destination / f"{name.replace(' ', '_')}-{country}.json"
            rows = []
            while True:
                query = urlencode({"scientificName": name, "country": country,
                                   "hasCoordinate": "true", "limit": 300, "offset": len(rows)})
                url = f"https://api.gbif.org/v1/occurrence/search?{query}"
                request = Request(url, headers={"User-Agent": "Mekong River Research public dataset"})
                with urlopen(request, timeout=60) as response:
                    page = json.load(response)
                rows.extend(page["results"])
                if page["endOfRecords"] or not page["results"]:
                    break
            if len(rows) != page["count"]:
                raise ValueError(f"Incomplete GBIF response for {name}, {country}")
            path.write_text(json.dumps({"count": page["count"], "results": rows}, ensure_ascii=False) + "\n",
                            encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    fetch(parser.parse_args().destination)
