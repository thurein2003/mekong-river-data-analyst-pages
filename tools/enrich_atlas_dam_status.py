"""Add conservative, source-located May 2024 Stimson status snapshots to GDW dams.

Usage: python enrich_dam_status.py INPUT_DAMS.json STIMSON_DAMS.csv OUTPUT_DAMS.json
"""
import argparse
from collections import defaultdict, Counter
import csv
import json
import math
from pathlib import Path
import re
import unicodedata

COUNTRY = {'Cambodia': 'KH', 'China': 'CN', 'Laos': 'LA',
           'Myanmar': 'MM', 'Thailand': 'TH', 'Vietnam': 'VN'}
PAGE = 'https://www.stimson.org/2024/all-dams-map-of-the-mekong-basin/'
WORKBOOK = 'https://docs.google.com/spreadsheets/d/1am93nGYZ3vkdX9CVWeC8o4XFi142h3rLN2YpxtY8H9g/edit'
STATUSES = {'Operational', 'Under Construction'}


def name_key(name):
    name = unicodedata.normalize('NFKC', name).casefold().strip()
    name = re.sub(r'\s+dam$', '', name)
    return ''.join(char for char in name if char.isalnum())


def distance_km(lat, lon, other_lat, other_lon):
    phi, phi2 = map(math.radians, [lat, other_lat])
    arc = math.sin((phi2 - phi) / 2) ** 2
    arc += math.cos(phi) * math.cos(phi2) * math.sin(math.radians(other_lon - lon) / 2) ** 2
    return 12742 * math.atan2(math.sqrt(arc), math.sqrt(1 - arc))


def enrich(dams_path, status_path):
    atlas = json.loads(dams_path.read_text(encoding='utf-8'))
    with status_path.open(newline='', encoding='utf-8-sig') as source:
        table = list(csv.DictReader(source))
    by_name = defaultdict(list)
    for ordinal, record in enumerate(table, start=2):
        if record['Current Status'] not in STATUSES:
            continue
        lat, lon = float(record['Latitude']), float(record['Longitude'])
        by_name[(COUNTRY[record['Country']], name_key(record['Name']))].append((ordinal, record, lat, lon))
    counts = Counter()
    for collection in atlas['features']:
        properties = collection['properties']
        if properties['category'] != 'dam' or not properties['name_as_reported']:
            continue
        candidates = {}
        for name in (properties['name'], properties['name_as_reported'], properties['alternative_name']):
            for ordinal, record, lat, lon in by_name.get((properties['country'], name_key(name)), ()):
                distance = distance_km(properties['latitude'], properties['longitude'], lat, lon)
                if distance <= 1.0:
                    candidates[ordinal] = (record, distance)
        if len(candidates) != 1:
            continue
        ordinal, (record, distance) = next(iter(candidates.items()))
        properties.update(
            operational_status=record['Current Status'],
            status_as_of='2024-05', status_as_of_precision='month',
            status_source_id='atlas-stimson-dams', status_source_url=PAGE,
            status_source_locator=f'Mekong Basin Dams (May 2024), row {ordinal}',
            status_source_workbook=WORKBOOK, status_source_name=record['Name'],
            status_match_distance_km=round(distance, 3),
        )
        if not properties['local_name']:
            properties['local_name'] = record['Local Name'].strip()
        if record['Subtype'].strip().casefold() == 'hydropower':
            properties['subtype'] = 'Hydropower dam'
        counts[properties['country']] += 1
    print('Unique dam name + country + ≤1 km:', sum(counts.values()), dict(sorted(counts.items())))
    return atlas


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dams', type=Path)
    parser.add_argument('status', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    atlas = enrich(args.dams, args.status)
    args.output.write_text(json.dumps(atlas, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
