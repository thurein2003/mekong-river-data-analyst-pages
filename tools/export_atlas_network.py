"""Extract the atlas's WGS84 directed reaches and source-validated station matches.

Requires SWORD v17b Asia hb44 shapefile, Shapely >=2, pyshp, and pyproj.
Run with --boundaries and --records from the matching project release.
"""
import argparse
import collections
import json
from pathlib import Path
import re

from pyproj import Geod
import shapefile
from shapely.geometry import Point, LineString, mapping, shape
from shapely.ops import linemerge
from shapely.strtree import STRtree


SOURCE = 'https://zenodo.org/records/15299138'
DIRECTION = 'upstream_to_downstream'
GEOD = Geod(ellps='WGS84')
SOURCE_TILE = 'shp/AS/as_sword_reaches_hb44_v17b'
MRC_NAVIGATION = 'https://laws.md.go.th/mrc/backend/images/viewfile/1-1-2023102622650IW.pdf#page=16'
RIVER_NAME_REVIEW = {
    '44291700021': ('Mekong River', MRC_NAVIGATION),
    '44291700211': ('Ruak River', MRC_NAVIGATION),
}
RIVER_ALIASES = {
    'mekong': {'mekong', 'mekongriver', 'lancang', 'lancangjiang', 'lancangriver', 'mekonglancang', 'mekonglancangjiang', 'lantsang', 'lantsangchiang', 'maenamkhong', 'maekhong'},
    'kok': {'kok', 'kokriver', 'maenamkok', 'nammaekok', 'namkok'},
    'sai': {'sai', 'sairiver', 'maesai', 'maenamsai', 'namsai'},
    'ruak': {'ruak', 'ruakriver', 'maeruak', 'maenamruak', 'namruak'},
    'namkhan': {'namkhan', 'namkhanriver', 'khanriver'},
    'namou': {'namou', 'namouriver', 'ouriver'},
    'namseuang': {'namseuang', 'namseuangriver', 'seuangriver', 'namxeuang'},
    'houaykhan': {'houaykhan', 'houaykhanriver'},
    'kon': {'kon', 'konriver', 'maenamkon', 'namkon'},
    'lao': {'lao', 'laoriver', 'maenamlao', 'nammaelao', 'namlao'},
    'fang': {'fang', 'fangriver', 'maenamfang', 'namfang'},
}


def normalize(value):
    return re.sub(r'[^\x61-\x7a0-9]', '', value.lower())


def ids(value):
    return tuple(dict.fromkeys(re.findall(r'[1-9][0-9]{9,}', str(value))))


def xy_distance(a, b):
    return abs(GEOD.inv(*a[:2], *b[:2])[2])


def endpoint_overlap(line, neighbor):
    return [min(xy_distance(p, q) for q in (neighbor.coords[0], neighbor.coords[-1])) for p in (line.coords[0], line.coords[-1])]


def orient(reach, reaches):
    line = reach['line']
    votes = []
    for neighbor, from_side in [(i, 'down') for i in reach['next']] + [(i, 'up') for i in reach['up']]:
        if neighbor not in reaches:
            continue
        before, after = endpoint_overlap(line, reaches[neighbor]['line'])
        if min(before, after) > 250 or abs(before - after) < 10:
            continue
        votes.append((before > after) if from_side == 'down' else (before < after))
    if not votes or len(set(votes)) != 1:
        return line, ''
    return (line if votes[0] else LineString(list(line.coords)[::-1])), DIRECTION


def read_source(path, basin, attributes_path):
    if path.suffix in {'.json','.geojson'}:
        if not attributes_path:
            raise ValueError('CUAHSI geometry requires the original Zenodo hb44 DBF via --attributes')
        with shapefile.Reader(dbf=str(attributes_path), encoding='utf8', encodingErrors='replace') as dbf:
            originals={str(row['reach_id']): row.as_dict() for row in dbf.iterRecords()}
        for item in json.loads(path.read_text())['features']:
            published = item['properties']
            original = originals[str(published['reach_id'])]
            assert ids(original['rch_id_dn']) == ids(published['rch_id_dn'])
            assert ids(original['rch_id_up']) == ids(published['rch_id_up'])
            assert original['river_name'].strip() == published['river_name'].strip()
            yield original, shape(item['geometry'])
        return
    with shapefile.Reader(str(path), encoding='utf8', encodingErrors='replace') as shp:
        for row in shp.iterShapeRecords(bbox=basin.bounds):
            yield row.record.as_dict(), shape(row.shape.__geo_interface__)

def start_rows(sword, basin, attributes_path):
    reaches = {}
    for record, geom in read_source(sword, basin, attributes_path):
        record = {name.lower(): value for name, value in record.items()}
        if record['network'] != 1:
            continue
        if geom.geom_type == 'MultiLineString':
            geom = linemerge(geom)
        if geom.geom_type != 'LineString' or geom.length == 0 or not basin.covers(geom.interpolate(.5, normalized=True)):
            continue
        key = str(record['reach_id'])
        if not re.fullmatch(r'44[0-9]{9}', key):
            raise ValueError(f'Unexpected SWORD reach ID {key}')
        if key in reaches:
            raise ValueError(f'Duplicate SWORD reach {key}')
        river_name = record.get('river_name','').strip()
        if river_name.lower() in {'','nodata','no data','none','nan','n/a'}:
            river_name = ''
        reaches[key] = {
            'line': geom,
            'next': ids(record.get('rch_id_dn', '')),
            'up': ids(record.get('rch_id_up', '')),
            'river': river_name,
            'review': RIVER_NAME_REVIEW.get(key),
            'length_m': record['reach_len'],
            'type': record.get('type', int(key[-1])),
        }
    return reaches


def export(boundaries_path, records_path, sword_path, output, dams_path=None, attributes_path=None):
    boundaries = json.loads(boundaries_path.read_text())
    records = json.loads(records_path.read_text())
    basin_feature = next(f for f in boundaries['features'] if f['properties']['layer']=='basin')
    basin = shape(basin_feature['geometry'])
    assert basin.is_valid and not basin.is_empty
    reaches = start_rows(sword_path, basin, attributes_path)
    features = []
    directions = {}
    paths = {}
    for key, reach in reaches.items():
        paths[key], directions[key] = orient(reach, reaches)
    route_edges = {}
    for key, reach in reaches.items():
        line = paths[key]
        route_edges[key] = [
            n for n in reach['next']
            if n in reaches
            and key in reaches[n]['up']
            and directions[key] == directions[n] == DIRECTION
            and key[-1] != '5' and n[-1] != '5'
            and xy_distance(line.coords[-1], paths[n].coords[0]) <= 250
        ]
        simplified = line.simplify(.00045, preserve_topology=False)
        geometry = mapping(simplified)
        geometry['coordinates'] = [[round(n, 5) for n in point] for point in simplified.coords]
        assert len({tuple(p) for p in geometry['coordinates']}) > 1
        data = {
            'id': key,
            'next': reach['next'][0] if len(reach['next']) == 1 else '',
            'nextIds': reach['next'],
            'routeNextIds': route_edges[key],
            'river': reach['review'][0] if reach['review'] else reach['river'],
            'river_as_reported': reach['river'],
            'network': 1,
            'length_m': round(reach['length_m'],1) if reach['length_m'] >= 0 else None,
            'direction': directions[key],
            'source_url': SOURCE,
            'source_locator': f'{SOURCE_TILE}.shp; reach_id {key}',
            'evidence_status': 'Published hydrographic model' if key[-1] != '5' else 'Unreliable topology flagged by SWORD',
            'license': 'CC BY 4.0',
        }
        if reach['review']:
            data['river_reference_url'] = reach['review'][1]
        features.append({'type':'Feature', 'id':key, 'geometry':geometry, 'properties':data})

    ordered_keys = list(reaches)
    ordered_lines = [paths[k] for k in ordered_keys]
    spatial = STRtree(ordered_lines)
    diagnostics = {}

    def match_point(point, river_name, site_id, main_limit, tributary_limit, method):
        tokens = {normalize(name.strip()) for name in re.split(r'[;,|/]', river_name) if name.strip()}
        aliases = {name for label in tokens for name in RIVER_ALIASES.get(label, {label, label+'river'})}
        radius = main_limit if aliases & RIVER_ALIASES['mekong'] else tributary_limit
        candidates = []
        nearby = []
        for index in spatial.query(point.buffer(.015)):
            key = ordered_keys[index]
            inferred = paths[key].project(point, normalized=True)
            nearest = paths[key].interpolate(inferred, normalized=True)
            distance = xy_distance(point.coords[0], nearest.coords[0])
            reach = reaches[key]
            river = reach['review'][0] if reach['review'] else reach['river']
            reaches_aliases = {normalize(part) for part in re.split(r'[;,|]', river) if part.strip()}
            nearby.append((round(distance), key, reaches[key]['river'], round(inferred, 3)))
            if (directions[key] == DIRECTION and key[-1] not in {'5','6'} and aliases & reaches_aliases and distance <= radius):
                candidates.append((distance, key, inferred))
        diagnostics[site_id] = {'river_as_reported': river_name, 'nearby': sorted(nearby)[:5]}
        if not candidates:
            return None
        distance, key, fraction = min(candidates)
        # Guard against channels entering a confluence beside the sample point.
        overlapping = [
            other for d, other, _ in candidates
            if other != key and abs(d-distance) < 30 and other not in route_edges[key] and key not in route_edges[other]
        ]
        if overlapping:
            return None
        result = {
            'reachId': key,
            'distanceM': round(distance),
            'fractionAlong': round(fraction, 4),
            'method': method,
        }
        if reaches[key]['review']:
            result['referenceUrl'] = reaches[key]['review'][1]
            result['method'] += '; reach name reviewed against MRC river-mouth descriptions'
        return result

    links = {}
    for station in records['records']:
        if station['coordinateType'] != 'station-point':
            continue
        assert station['lat'] is not None and station['lon'] is not None
        point = Point(station['lon'], station['lat'])
        match = match_point(point, station['river'], station['id'], 500, 250,
                            'Published station point matched to the same named SWORD river; distance to centerline')
        if match:
            links[station['id']] = match

    facility_links = {}
    if dams_path:
        for feature in json.loads(dams_path.read_text())['features']:
            props = feature['properties']
            if (feature['geometry']['type'] != 'Point' or props['category'] != 'dam'
                    or props.get('source_id') != 'atlas-gdw-v1' or not props.get('river_as_reported')
                    or not props.get('river_reach_id') or str(props.get('publisher_quality_flag', '')).startswith(('4', '5'))):
                continue
            point = shape(feature['geometry'])
            match = match_point(point, props['river_as_reported'], props['id'], 500, 150,
                                'Published GDW barrier coordinate matched to the same named SWORD river; distance to centerline')
            if match:
                facility_links[props['id']] = match

    (output.parent/'network-station-diagnostics.json').write_text(json.dumps(diagnostics, indent=2, ensure_ascii=False))
    source_ref = {
        'title':'SWOT River Database (SWORD) v17b',
        'source_url':SOURCE,
        'download_url':'https://zenodo.org/api/records/15299138/files/SWORD_v17b_shp.zip/content',
        'citation':'Altenau et al. (2025), SWOT River Database (SWORD) v17b. Zenodo. https://doi.org/10.5281/zenodo.15299138.',
        'license':'CC BY 4.0',
        'license_url':'https://creativecommons.org/licenses/by/4.0/',
        'geometry_source_url': 'https://arcgis.cuahsi.org/arcgis/rest/services/SWOT/world_SWORD_reaches_mercator_v17b/FeatureServer/0' if attributes_path else SOURCE,
        'method':'Asia tile hb44 connected network 1, selected by reach midpoint within the project’s published Mekong basin boundary. Generalized lines retain reach endpoints. Coordinate order verified against published upstream/downstream neighbors; source edges preserved.',
        'limitations':'Hydrographic model generally covers channels around 30 m wide or wider. It is not real-time flow, a navigational map, or a contaminant transport model. Routing requires reciprocal published edges, compatible endpoints and explicit direction. Seasonal reversals and some side channels are not resolved.',
        'checked':'2026-12-11',
    }
    output.write_text(json.dumps({'type':'FeatureCollection', 'version':'1.0.0', 'source':source_ref, 'stationLinks':links, 'facilityLinks':facility_links, 'features':features}, ensure_ascii=False, separators=(',',':'))+'\n')
    print(len(features),'reaches;', collections.Counter(directions.values()), ';', sum(map(len, route_edges.values())), 'routable edges;', len(links),'station matches;', len(facility_links),'facility matches; file bytes', output.stat().st_size)


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--shapefile', type=Path, required=True)
    parser.add_argument('--boundaries', type=Path, required=True)
    parser.add_argument('--records', type=Path, required=True)
    parser.add_argument('--attributes', type=Path)
    parser.add_argument('--dams', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    args=parser.parse_args()
    export(args.boundaries, args.records, args.shapefile, args.output, args.dams, args.attributes)
