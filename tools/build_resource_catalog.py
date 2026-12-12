"""Combine public source catalogs and add citations used elsewhere on the website."""

import argparse
import csv
import io
import json
import re
from collections import Counter
from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit


COLLECTIONS = {
    "sources.csv": "release",
    "documentary-sources.csv": "documentary",
    "map-sources.csv": "gis",
    "species-sources.csv": "species",
    "loricariid-sources.csv": "loricariid",
    "atlas-integration-sources.csv": "gis",
}
DOCUMENTS = {
    "README.md": "methods", "ATLAS_RELEASE.md": "maps", "WATER_QUALITY_RELEASE.md": "water",
    "LORICARIID_RELEASE.md": "fish", "SPECIES_DATA_DICTIONARY.md": "fish", "SPECIES_CHANGELOG.md": "fish",
}
PAGES = {
    "index.html": "imagery", "atlas-coverage.html": "maps", "fish-documentary.html": "fish",
    "fish-pathology.html": "fish", "fish.html": "fish",
}
GNW = "https://www.globalnaturewatch.org"


def rows(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def url_key(url):
    uri = urlsplit(url.strip())
    return (uri.hostname or "").removeprefix("www."), uri.path.rstrip("/"), uri.query


def cited_topic(url, title, default):
    host = urlsplit(url).hostname
    if host == "creativecommons.org" or "terms" in title.lower() or "usage policy" in title.lower():
        return "methods"
    if host == "commons.wikimedia.org":
        return "imagery"
    if "naturalearthdata.com" in (host or ""):
        return "maps"
    return default


def topic(row, collection):
    identity = row["release_source_id"].lower()
    suffix = identity.split(":", 1)[-1]
    title = row["title"].lower()
    description = " ".join((suffix, title, row["publisher"].lower()))
    if "photograph" in row["status"].lower() or "photo" in suffix or url_key(row["source_url"])[0] == "commons.wikimedia.org":
        return "imagery"
    if identity.startswith("news:") or re.search(
        r"news-final|\b(dvb|khaosod|tnews|vnexpress|myanmar now|greenway|facebook|daily news|laotian times|vietnam news)\b",
        description,
    ):
        return "news"
    if collection in {"species", "loricariid"}:
        return "fish"
    if suffix in {"water-mrc-permission", "mrc-swagger", "research-check-mm-yearbook"}:
        return "methods"
    if re.search(r"hydromet|hydrolog|\brainfall\b|\bdischarge\b|rating.curve|gpm|mrc.weekly|mrc.live|atlas.(dam|odm-dams|gdw|shen|sword|hydrosheds)|water.(rain|flood|dmh)|hydrobasins|water.get.level|hii.level", description):
        return "hydrology"
    if re.search(r"aquaculture|fishery|fisheries|\bfish\b|ปลา|ငါး|鱼|aqua\b|\bfadm\b|\bnk-moc\b", description) and not re.search(
        r"epo0[19]|environmental quality|surface.water|arsenic.monitoring", description,
    ):
        return "fish"
    if re.search(r"\bcodex\b|water.quality|surface.water|turbidity|arsenic|\bpcd\b|\bepo0[19]\b|\bird.(laos|s4)\b|gemstat|\bwepa\b|water.(s4|mee|lmc)|tai.*(incident)|thaigov.sai|คุณภาพน้ำ|水质", description):
        return "water"
    if re.search(r"gold|minerals|mining|agriculture|industry|wastewater|sand|forest.cover|cropland|shoreline|plastic|construction|bridge|\bsez\b|atlas.(usgs|hw|shan|gem|ramsar|odm-protected)|certificate", description):
        return "pressures"
    if collection == "gis" or re.search(r"geo(names|spatial)|basemap|\bleaflet\b|earth observation|\bsatellite\b|natural earth|topograph", description):
        return "maps"
    if collection == "documentary":
        return "fish"
    return "methods"


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.current = None
        self.refs = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.current = (dict(attrs).get("href", ""), [])

    def handle_data(self, data):
        if self.current:
            self.current[1].append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self.current:
            url, label = self.current
            self.refs.append((url, " ".join("".join(label).split())))
            self.current = None


def build(root, check):
    data = root / "docs" / "data"
    base = []
    for file, collection in COLLECTIONS.items():
        for row in rows(data / file):
            base.append({**row, "resource_topic": topic(row, collection), "catalog_collection": collection, "cited_in": file})
    fields = list(base[0])
    catalog = list(base)
    seen = {url_key(row["source_url"]) for row in base}

    def add(url, title, group, locator, **metadata):
        uri = urlsplit(url)
        if uri.scheme not in {"http", "https"} or not uri.hostname or uri.username or uri.password:
            return
        if "thurein2003.github.io" == uri.hostname or uri.path.startswith("/thurein2003/mekong-river-data-analyst"):
            return
        key = url_key(url)
        if key in seen:
            return
        seen.add(key)
        row = dict.fromkeys(fields, "")
        row.update(release_source_id="resource:" + sha256(url.encode()).hexdigest()[:16],
                   publisher=uri.hostname.removeprefix("www."), title=title or uri.hostname, source_url=url,
                   access_status="Publisher link", status="Cited reference", resource_topic=group,
                   catalog_collection="references", cited_in=locator)
        row.update(metadata)
        catalog.append(row)

    add(GNW + "/map/", "Global Nature Watch interactive map", "maps", "Map · Live forest monitoring",
        publisher="World Resources Institute", status="Publisher source platform",
        coverage="Mekong–Lancang forest monitoring view in the atlas", source_language="en", last_checked="2026-12-12")
    add("https://tiles.globalforestwatch.org/", "Global Nature Watch Tile Cache", "maps", "Map · Mekong forest monitoring",
        publisher="World Resources Institute", status="Publisher tile service",
        coverage="Mekong–Lancang main channel corridor (500 miles either side) and drainage basin", source_language="en", last_checked="2026-12-12")
    add("https://developers.google.com/earth-engine/datasets/catalog/UMD_hansen_global_forest_change_2025_v1_13",
        "Hansen Global Forest Change v1.13", "maps", "Map · Mekong forest monitoring",
        publisher="Hansen et al. / UMD, Google, USGS and NASA", source_language="en", last_checked="2026-12-12",
        coverage="Canopy in 2000 and tree-cover loss in 2001–2025. Atlas displays the Mekong–Lancang extent.",
        license="CC BY 4.0", license_url="https://creativecommons.org/licenses/by/4.0/",
        attribution="Hansen et al. (2013), DOI 10.1126/science.1244693. Tiles served by World Resources Institute.")
    add("https://globalnaturewatch.org/help/map/", "Global Nature Watch map and embedding guide", "maps",
        "Map · Live forest monitoring", publisher="World Resources Institute", source_language="en", last_checked="2026-12-12")
    add("https://globalnaturewatch.org/terms/", "Global Nature Watch Terms of Service", "methods",
        "Map · Live forest monitoring", publisher="World Resources Institute", source_language="en", last_checked="2026-12-12")
    add("https://commons.wikimedia.org/wiki/File:Mekong_in_Nong_Khai_4.jpg", "Mekong River at Nong Khai", "imagery",
        "Overview and fish documentary", publisher="Christophe95", license="CC BY-SA 4.0",
        license_url="https://creativecommons.org/licenses/by-sa/4.0/", attribution="Christophe95 · Wikimedia Commons")

    for file, group in PAGES.items():
        parser = Links()
        parser.feed((root / "docs" / file).read_text(encoding="utf-8"))
        for url, title in parser.refs:
            add(url, title, cited_topic(url, title, group), file)
    for file, group in DOCUMENTS.items():
        source = (root / file).read_text(encoding="utf-8")
        for title, url in re.findall(r"\[([^\]\n]+)\]\((https?://(?:[^\s()]|\([^()\s]*\))+)\)", source):
            add(url, title, cited_topic(url, title, group), file)
    extra = json.loads((data / "pressure-examples.json").read_text(encoding="utf-8"))
    for entry in extra:
        for source in entry["sources"]:
            add(source["url"], source["title"], "pressures", "Water Quality · " + entry["title"]["en"])
    for file, group in {"environmental.csv": "water", "water-measurements.csv": "water", "fish-events.csv": "fish",
                        "news-mentions.csv": "news", "species-references.csv": "fish"}.items():
        for row in rows(data / file):
            title = row.get("headline") or row.get("title") or row.get("source_locator") or row.get("source_id")
            add(row["source_url"], title, group, file)
            if row.get("primary_source_url"):
                add(row["primary_source_url"], row.get("primary_source_locator") or "Primary station monitoring report", group, file)
    if len({row["release_source_id"] for row in catalog}) != len(catalog):
        raise ValueError("Duplicate source entry IDs")
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=fields, lineterminator="\n")
    writer.writeheader()
    writer.writerows(catalog)
    path = data / "resource-catalog.csv"
    payload = buffer.getvalue().encode("utf-8")
    if check:
        if path.read_bytes() != payload:
            raise ValueError("Regenerate the resource catalog")
    else:
        path.write_bytes(payload)
    print(f"{len(catalog)} entries · {len(base)} catalog entries · {len(catalog) - len(base)} additional citations")
    print(", ".join(f"{key} {value}" for key, value in sorted(Counter(row["resource_topic"] for row in catalog).items())))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("."))
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    build(args.root, args.check)
