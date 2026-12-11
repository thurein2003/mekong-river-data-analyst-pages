"""Export four GRanD-linked Lancang reservoir elevation series from Shen et al. v2.

Usage: python export_shen_levels.py ATLAS_GDW.json "01 res_loc.zip" "02 res_wse.zip" OUTPUT_DIRECTORY
A directory of the four named publisher CSV members can replace the levels ZIP.
CSV member CRCs and the location package MD5 are verified in either mode.
"""
import argparse
import csv
from datetime import date
import hashlib
import io
import json
import math
from pathlib import Path
import zipfile
import zlib

import shapefile
from shapely.geometry import Point, shape

SOURCE = 'https://doi.org/10.5281/zenodo.7251283'
PAPER = 'https://doi.org/10.5194/essd-14-5671-2022'
LOCATION_MD5 = '0e14676aa6f39d6e87110135b1dcbab4'
LEVEL_MD5 = '694f5049cd07c8a23fc62095cd9b6988'
MEMBERS = {
    '5117': ('gdw-reservoir-1785', 'Manwan', 'Enhanced Measurement/noOBS/time-series', 'meanALLwithsalcs2', 3573950129),
    '7037': ('gdw-reservoir-6989', 'Dachaoshan', 'Enhanced Measurement/noOBS/time-series', 'meanALLwithsalcs2', 2698739742),
    '7181': ('gdw-reservoir-7111', 'Jinghong', 'Enhanced Measurement/noOBS/time-series', 'meanALLwithsalcs2', 1086174072),
    '7232': ('gdw-reservoir-7160', 'Nuozhadu', 'Standard Measurement/noOBS/IC2', 'ic2wl', 1302168749),
}
SOURCE_OPS = {
    'meanALLwithsalcs2': 'Publisher enhanced multi-mission altimetry product',
    'ic2wl': 'Publisher standard ICESat-2 altimetry product',
}
PUBLISHED_STATUS = 'Published satellite-derived elevation estimate'


def md5_check(path, expected):
    digest = hashlib.md5(usedforsecurity=False)
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    if digest.hexdigest() != expected:
        raise ValueError(f'Unrecognized publisher archive {path.name}')


def matched_locations(atlas_path, location_path):
    md5_check(location_path, LOCATION_MD5)
    with zipfile.ZipFile(location_path) as archive:
        base = '01 res_loc/shps_338res/338dam.'
        reader = shapefile.Reader(
            shp=archive.open(base + 'shp'), shx=archive.open(base + 'shx'),
            dbf=archive.open(base + 'dbf'), encoding='latin-1',
        )
        locations = {str(r.record['GRAND_ID']): r for r in reader.iterShapeRecords()}
    atlas = {f['id']: f for f in json.loads(atlas_path.read_text(encoding='utf-8'))['features']}
    for grand, (gid, name, _, _, _) in MEMBERS.items():
        source = locations[grand]
        feature = atlas[gid]
        source_point = Point(source.shape.points[0])
        if (
            str(feature['properties']['grand_id']) != grand
            or source.record['DAM_NAME'].strip() != name
            or not shape(feature['geometry']).covers(source_point)
        ):
            raise ValueError(f'Reservoir identity or site coordinate mismatch for GRanD {grand}')


def export(atlas_path, location_path, level_path, output):
    matched_locations(atlas_path, location_path)
    if level_path.is_dir():
        data_for = lambda grand, _member: (level_path / f'{grand}.csv').read_bytes()
    else:
        md5_check(level_path, LEVEL_MD5)
        def data_for(_grand, member):
            with zipfile.ZipFile(level_path) as archive:
                return archive.read(member)

    series, all_rows = {}, []
    for grand, (gid, _name, folder, column, expected_crc) in MEMBERS.items():
        member = f'water level/{folder}/wse_time-series_{grand}.csv'
        contents = data_for(grand, member)
        if zlib.crc32(contents) != expected_crc:
            raise ValueError(f'Reservoir input did not match the publisher ZIP entry {member}')
        reader = csv.DictReader(io.StringIO(contents.decode('utf-8-sig')))
        records = []
        for ordinal, row in enumerate(reader, start=2):
            raw = row[column].strip()
            if raw in ('', 'NA', '999'):
                continue
            value = float(raw)
            if not math.isfinite(value) or value == 999:
                raise ValueError(f'Unexpected level {member} row {ordinal}')
            day = date(int(row['year']), int(row['month']), int(row['day'])).isoformat()
            records.append({
                'record_id': f'shen-reservoir-v2:{grand}:{day}', 'site_id': gid,
                'start_date': day, 'end_date': day, 'date_precision': 'day',
                'plot_value': value, 'qualifier': '=', 'original_result': raw,
                'original_unit': 'm', 'source_url': SOURCE,
                'source_locator': f'02 res_wse.zip; {member}; row {ordinal}; {column}',
                'dataset_version': 'Shen v2', 'source_id': 'atlas-shen-level',
                'source_license': 'CC BY 4.0', 'evidence_status': PUBLISHED_STATUS,
                'vertical_datum': 'EGM2008 geoid', 'method': SOURCE_OPS[column],
            })
        records.sort(key=lambda r: r['start_date'])
        if len(records) < 2 or len(records) != len({r['record_id'] for r in records}):
            raise ValueError(f'Reservoir series is incomplete or contains duplicate days for GRanD {grand}')
        series[gid] = [{
            'parameter': 'reservoir_water_level', 'matrix': 'satellite_altimetry',
            'unit': 'm', 'vertical_datum': 'EGM2008 geoid', 'method': SOURCE_OPS[column],
            'source_url': SOURCE, 'method_url': PAPER, 'records': records,
        }]
        all_rows.extend(records)
        print(f"{gid}: {len(records)} dates, {records[0]['start_date']} to {records[-1]['end_date']}")
    output.mkdir(parents=True, exist_ok=True)
    (output / 'reservoir-series.json').write_text(
        json.dumps({'source_url': SOURCE, 'source_license': 'CC BY 4.0', 'sites': series},
                   ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8',
    )
    with (output / 'reservoir-series.csv').open('w', newline='', encoding='utf-8') as stream:
        writer = csv.DictWriter(stream, fieldnames=list(all_rows[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(all_rows)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('atlas', type=Path)
    parser.add_argument('location_zip', type=Path)
    parser.add_argument('water_levels', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    export(args.atlas, args.location_zip, args.water_levels, args.output)
