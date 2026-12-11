"""Export the Mekong–Lancang subset of Global Dam Watch v1.0 (CC BY 4.0).

Usage: python tools/export_atlas_dams.py GDW_v1_0_shp.zip docs/data/map-boundaries.json OUTPUT.geojson
Dependencies: pyshp 3 and shapely 2. Reservoir geometry is clipped to the atlas basin,
then simplified at 0.0008 degrees and rounded to five decimals for web use.
"""

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import zipfile

import shapefile
from shapely import force_2d, get_parts, make_valid, set_precision, union_all
from shapely.geometry import Point, box, mapping, shape
from shapely.prepared import prep

ISO2 = {
    'Cambodia': 'KH', 'China': 'CN', 'Laos': 'LA',
    'Myanmar': 'MM', 'Thailand': 'TH', 'Vietnam': 'VN',
}
GDW = 'https://doi.org/10.6084/m9.figshare.25988293.v1'
GDW_MD5 = '5064cf2315ef6159d9133b03596e761a'
UPDATED = '2026-12-11'
CC_BY = 'CC BY 4.0'
SA = 'CC BY-SA 3.0'
LICENSE_URLS = {
    'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
    SA: 'https://creativecommons.org/licenses/by-sa/3.0/',
}
COMMONS = 'https://commons.wikimedia.org/wiki/File:'


def photo(title, asset, photographer, license_name, date, caption):
    return {
        'url': COMMONS + title, 'asset': f'assets/atlas/{asset}',
        'photographer': photographer, 'license': license_name,
        'license_url': LICENSE_URLS[license_name], 'date': date,
        'caption': caption, 'changes': 'Reduced-size Wikimedia Commons preview',
    }


NAM_NGUM = [
    photo('Nam_Ngum_1_Dam.JPG', 'atlas-nam-ngum.jpg',
          'Chaoborus', SA, '2011-12-01', 'Nam Ngum 1 Dam'),
]
NAM_NGUM_ISLANDS = [
    photo('Islands_on_Nam_Ngum_Lake.JPG', 'atlas-nam-ngum-islands.jpg',
          'Chaoborus', SA, '2011-12-01', 'Islands in the Nam Ngum reservoir'),
    photo('Islands_on_Nam_Ngum_Lake-2.JPG', 'atlas-nam-ngum-islands-2.jpg',
          'Chaoborus', SA, '2011-12-01', 'Second view of islands in the Nam Ngum reservoir'),
]
JINGHONG = [
    photo('Jinghong_dam.jpg', 'atlas-jinghong.jpg', 'Ulrich Gail',
          'CC0 1.0', '2011-02-22', 'Jinghong Dam and its reservoir'),
]
YONGCHANG = [
    photo('The_Yongchang_Lancang_River_Bridge.jpg', 'atlas-yongchang.jpg',
          'Glabb', SA, '2026-09-03', 'Yongchang Lancang River Bridge under construction'),
]
# These supplements match named dams by GDW ID. Atlas site coordinates still come from GDW.
EXTRAS = {
    342: {'name': 'Nam Ngum 1', 'local_name': 'ເຂື່ອນໄຟຟ້ານຳ້ງື່ມ 1',
          'reference_url': 'https://edlgen.com.la/project/nam_ngum_1hpp/',
          'reference_label': 'EDL-Generation operator profile', 'subtype': 'Hydropower dam'},
    1920: {'name': 'Pak Mun Dam', 'local_name': 'เขื่อนปากมูล', 'township': 'Khong Chiam',
           'reference_url': 'https://www.egat.co.th/home/en/pak-mun-dm-about/',
           'reference_label': 'EGAT operator profile', 'subtype': 'Hydropower dam'},
    7111: {'name': 'Jinghong Dam', 'local_name': '景洪大坝', 'township': 'Jinghong',
           'reference_url': 'https://www.lmcwater.org.cn/authoritative_opinion/study/202009/P020200904567188882351.pdf#page=27',
           'reference_label': 'Lancang-Mekong Water Resources Cooperation Center',
           'subtype': 'Hydropower dam'},
    7209: {'name': 'Xiaowan Dam', 'local_name': '小湾坝',
           'reference_url': 'https://www.lmcwater.org.cn/authoritative_opinion/study/202009/P020200904567188882351.pdf#page=27',
           'reference_label': 'Lancang-Mekong Water Resources Cooperation Center',
           'subtype': 'Hydropower dam'},
}
PHOTOSETS = {('dam', 342): NAM_NGUM, ('reservoir', 342): NAM_NGUM_ISLANDS,
             ('dam', 7111): JINGHONG, ('reservoir', 7111): JINGHONG}


def attach_photos(properties, images):
    if images:
        first = images[0]
        properties.update(
            photos=images, photo_url=first['url'], photo_asset=first['asset'],
            photographer=first['photographer'], photo_license=first['license'],
            photo_license_url=first['license_url'], photo_date=first['date'],
        )
    return properties


def clean(value):
    return value.strip() if isinstance(value, str) else value if value is not None and value >= 0 else ''


def feature(properties, geom):
    return {'type': 'Feature', 'id': properties['id'],
            'properties': properties, 'geometry': mapping(geom)}


def gdw_properties(row, category, point, marker_accuracy):
    gid = row['GDW_ID']
    dam_name = clean(row['DAM_NAME'])
    reservoir_name = clean(row['RES_NAME'])
    barrier_type = clean(row['DAM_TYPE'])
    if category == 'dam':
        name = dam_name or reservoir_name or f'Unnamed dam {gid}'
    elif category == 'infrastructure':
        name = dam_name or reservoir_name or f'{barrier_type or "River barrier"} {gid}'
    else:
        name = reservoir_name or (f'{dam_name} Reservoir' if dam_name else f'Unnamed reservoir {gid}')
    main_use = clean(row['MAIN_USE'])
    subtype = 'Reservoir' if category == 'reservoir' else (
        'Hydropower dam' if row['USE_ELEC'] or clean(row['POWER_MW']) else barrier_type
    )
    props = {
        'id': f'gdw-{category}-{gid}', 'name': name, 'local_name': '',
        'category': category, 'subtype': subtype, 'country': ISO2[row['COUNTRY']],
        'province': clean(row['ADMIN_UNIT']), 'township': '',
        'coordinate_accuracy': marker_accuracy, 'river': clean(row['RIVER']),
        'watershed': 'Mekong–Lancang', 'operational_status': '', 'reported_date': '',
        'description': '', 'environmental_findings': '', 'source_url': GDW,
        'source_locator': f'GDW {("reservoirs" if category == "reservoir" else "barriers")} v1.0; GDW_ID {gid}',
        'evidence_status': 'Published infrastructure inventory',
        'photo_url': '', 'photographer': '', 'photo_license': '', 'photo_license_url': '',
        'last_updated': UPDATED, 'source_license': CC_BY, 'source_id': 'atlas-gdw-v1',
        'latitude': round(point.y, 6), 'longitude': round(point.x, 6),
        'inventory_id': gid, 'grand_id': clean(row['GRAND_ID']), 'linked_reservoir_id': '', 'linked_barrier_id': '',
        'river_reach_id': clean(row['HYRIV_ID']), 'hydrobasin_id': clean(row['HYBAS_L12']),
        'basin_as_reported': clean(row['MAIN_BASIN']), 'subbasin_as_reported': clean(row['SUB_BASIN']),
        'river_as_reported': clean(row['RIVER']),
        'name_as_reported': reservoir_name if category == 'reservoir' else dam_name,
        'alternative_name': clean(row['ALT_NAME']), 'near_city_as_reported': clean(row['NEAR_CITY']),
        'secondary_country_as_reported': clean(row['SEC_CNTRY']),
        'construction_year_as_reported': clean(row['YEAR_DAM']),
        'construction_date_as_reported': clean(row['YEAR_TXT']),
        'barrier_type_as_reported': barrier_type, 'main_use_as_reported': main_use,
        'capacity_million_m3': clean(row['CAP_MCM']),
        'installed_power_mw': clean(row['POWER_MW']), 'reservoir_area_km2': clean(row['AREA_SKM']),
        'height_m': clean(row['DAM_HGT_M']),
        'publisher_quality_flag': clean(row['QUALITY']), 'publisher_input': clean(row['ORIG_SRC']),
        'source_publication_date': '2024-07-25',
    }
    if props['river'] in {'Lacang', 'Lancang', 'Lancang Jiang'}:
        props['river'] = 'Mekong / Lancang'
    if category == 'dam':
        props.update(EXTRAS.get(gid, {}))
    elif category == 'reservoir' and gid == 342:
        props.update(name='Nam Ngum Reservoir', local_name='ອ່າງເກັບນ້ຳນ້ຳງື່ມ',
                     reference_url='https://edlgen.com.la/project/nam_ngum_1hpp/',
                     reference_label='EDL-Generation operator profile')
    return attach_photos(props, PHOTOSETS.get((category, gid), []))


def layers(archive, stem):
    path = f'GDW_v1_0_shp/GDW_{stem}_v1_0'
    with archive.open(path + '.shp') as shp, archive.open(path + '.shx') as shx, archive.open(path + '.dbf') as dbf:
        yield from shapefile.Reader(shp=shp, shx=shx, dbf=dbf, encoding='utf-8').iterShapeRecords()


def bridge():
    point = Point(99.74417, 24.89250)
    props = {
        'id': 'cn-yongchang-lancang-bridge', 'name': 'Yongchang Lancang River Bridge',
        'local_name': '永昌澜沧江大桥', 'category': 'infrastructure', 'subtype': 'Road bridge',
        'country': 'CN', 'province': 'Yunnan', 'township': '',
        'coordinate_accuracy': 'Approximate bridge crossing, map reference',
        'river': 'Mekong / Lancang', 'watershed': 'Mekong–Lancang',
        'operational_status': 'Under construction (September 2026 report)',
        'reported_date': '2026-09-04',
        'description': 'Yunnan’s transport department reported tower foundation work at the Lancang River crossing on the Yongping–Changning Expressway.',
        'environmental_findings': '',
        'source_url': 'https://jtyst.yn.gov.cn/xyxw/202609/t20260907_4190572.html',
        'source_locator': 'Yunnan Department of Transport, Yongchang project section',
        'evidence_status': 'Published project report',
        'photo_url': '', 'photographer': '', 'photo_license': '', 'photo_license_url': '',
        'last_updated': UPDATED, 'source_license': 'Factual summary; publisher link',
        'source_id': 'atlas-yunnan-transport',
        'latitude': point.y, 'longitude': point.x,
        'coordinate_source_url': 'https://zh.wikipedia.org/wiki/永昌澜沧江大桥',
        'reference_url': 'https://www.baoshan.gov.cn/info/7711/10392154.htm',
        'reference_label': 'Baoshan municipal project report',
    }
    return feature(attach_photos(props, YONGCHANG), point)


def polygon_parts(geometry):
    return [part for part in get_parts(geometry) if part.geom_type in ('Polygon', 'MultiPolygon')]


def export(archive_path, boundaries_path):
    digest = hashlib.md5(usedforsecurity=False)
    with archive_path.open('rb') as source:
        while data := source.read(1024 * 1024):
            digest.update(data)
    if digest.hexdigest() != GDW_MD5:
        raise ValueError('GDW v1.0 shapefile archive failed publisher MD5 verification')
    boundary = json.loads(boundaries_path.read_text(encoding='utf-8'))
    basin = force_2d(make_valid(shape(next(
        f['geometry'] for f in boundary['features'] if f['properties']['layer'] == 'basin'
    ))))
    inside = prep(basin)
    barriers, reservoirs = {}, {}
    with zipfile.ZipFile(archive_path) as archive:
        for source in layers(archive, 'barriers'):
            row = source.record.as_dict()
            x, y = source.shape.points[0]
            if not (basin.bounds[0] <= x <= basin.bounds[2] and basin.bounds[1] <= y <= basin.bounds[3]):
                continue
            point = Point(round(x, 6), round(y, 6))
            if row['COUNTRY'] not in ISO2 or row['MAIN_BASIN'] not in ('', 'Mekong') or not inside.covers(point):
                continue
            category = 'dam' if 'dam' in row['DAM_TYPE'].lower() else 'infrastructure'
            accuracy = 'Published GDW river-network location; horizontal accuracy unspecified'
            props = gdw_properties(row, category, point, accuracy)
            barriers[row['GDW_ID']] = feature(props, point)

        for source in layers(archive, 'reservoirs'):
            row = source.record.as_dict()
            gid = row['GDW_ID']
            if gid not in barriers or not inside.intersects(box(*source.shape.bbox)):
                continue
            original = force_2d(make_valid(shape(source.shape.__geo_interface__)))
            parts = polygon_parts(original.intersection(basin))
            if not parts:
                continue
            geom = set_precision(union_all(parts).simplify(.0008, preserve_topology=True), .00001)
            if geom.is_empty or not geom.is_valid or geom.geom_type not in {'Polygon', 'MultiPolygon'}:
                raise ValueError(f'Invalid clipped GDW reservoir {gid}')
            point = geom.representative_point()
            accuracy = 'Generalized source reservoir polygon; representative point for indexing'
            props = gdw_properties(row, 'reservoir', point, accuracy)
            props['linked_barrier_id'] = barriers[gid]['id']
            reservoirs[gid] = feature(props, geom)
            barriers[gid]['properties']['linked_reservoir_id'] = props['id']
    features = sorted([*barriers.values(), *reservoirs.values(), bridge()], key=lambda f: f['id'])
    assert len({f['id'] for f in features}) == len(features)
    return {'type': 'FeatureCollection', 'features': features}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('boundaries', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    result = export(args.archive, args.boundaries)
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    print(dict(sorted(Counter((f['properties']['category'], f['properties']['country']) for f in result['features']).items())))
