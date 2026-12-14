import {fetchFile} from './common.js';

const json = name => fetchFile('data/' + name).then(response => response.json());
const optional = (name, fallback) => json(name).catch(error => {
  console.error(error);
  return fallback;
});

export const normalizePlace = value => value.normalize('NFKC').toLocaleLowerCase();
export const positioned = row => Number.isFinite(row.lat) && Number.isFinite(row.lon);
export const stationID = row => row?.properties?.site_id || row?.siteId || row?.id;

export function riverKey(value = '') {
  const key = normalizePlace(value.trim().replace(/\s*\((?:Thailand|Myanmar|China|Laos|Cambodia|Viet ?Nam)\)$/i, '').replace(/ river$/i, ''));
  if (['mekong', 'mekong main stem', 'lancang', 'lacang', 'lancang jiang', 'lancang (mekong)', 'mekong / lancang', 'lancang / mekong'].includes(key)) return 'mekong';
  if (['kok', 'mae kok', 'nam kok'].includes(key)) return 'kok';
  if (['sai', 'sai-ruak', 'sai / ruak', 'ruak'].includes(key)) return 'sai–ruak';
  return key;
}

export function mapLink(feature, species) {
  const query = new URLSearchParams();
  if (feature) query.set('feature', feature);
  if (species) query.set('species', species);
  return 'map.html' + (query.size ? '?' + query : '');
}

export function settlementLocation(row) {
  if (!row || !positioned(row) || !row.sourceUrl || !row.locationSourceUrl) return '';
  if (row.kind === 'station' && row.coordinateType === 'station-point') return 'point';
  if (row.kind === 'fish' && row.coordinateType === 'reported-area' && row.evidence === 'Documented fish observation') return 'area';
  return '';
}

export function settlementLink(row) {
  const query = new URLSearchParams({view: 'watershed', terrain: 'buildings', feature: row.id});
  return 'map.html?' + query;
}

export function waterLink(feature, view, measure, matrix) {
  const query = new URLSearchParams({feature});
  if (view) query.set('view', view);
  if (measure) query.set('measure', measure);
  if (matrix) query.set('matrix', matrix);
  return 'water-quality.html?' + query + '#water-analytics';
}

export function featureRecord(feature) {
  const p = feature.properties;
  const [lon, lat] = feature.geometry?.type === 'Point' ? feature.geometry.coordinates : [null, null];
  return {
    id: p.id, kind: p.category, name: p.name, nameAsReported: p.local_name,
    country: p.country, countries: (p.country_codes || p.country || '').split('|').filter(Boolean),
    province: p.province, river: p.river, date: p.reported_date, evidence: p.evidence_status,
    summary: p.description, sourceUrl: p.source_url, sourceLocator: p.source_locator,
    locationSourceUrl: p.location_reference_url,
    coordinateType: p.category === 'station' && lon !== null && p.location_reference_url ? 'station-point' : '',
    coordinateScope: p.coordinate_accuracy, lat, lon, feature, properties: p,
  };
}

let atlasData, pointRecords, waterFeatures;
function readMapRecords() {
  return pointRecords ??= json('map-records.json').catch(error => {
    pointRecords = undefined;
    throw error;
  });
}

function readWaterFeatures() {
  return waterFeatures ??= json('water-features.geojson').catch(error => {
    waterFeatures = undefined;
    throw error;
  });
}

export async function readSettlementRecord(id) {
  const base = (await readMapRecords()).records.find(row => row.id === id);
  if (base) return settlementLocation(base) ? base : undefined;
  const feature = (await readWaterFeatures()).features.find(item => item.properties.id === id);
  if (feature) {
    const row = featureRecord(feature);
    if (settlementLocation(row)) return row;
  }
}

export function readAtlas() {
  return atlasData ??= Promise.all([
    readMapRecords(),
    optional('atlas-features.geojson', {features: [], unavailable: true}),
    readWaterFeatures().catch(error => {
      console.error(error);
      return {features: [], unavailable: true};
    }),
  ]).then(([base, atlas, water]) => {
    const supplement = new Map([...atlas.features, ...water.features].map(feature => [feature.properties.id, feature]));
    const sediment = new Set(water.sediment_station_ids);
    const records = base.records.map(row => {
      const properties = {
        ...supplement.get(row.id)?.properties,
        ...(sediment.has(row.id) ? {sample_matrices: 'surface_water|sediment'} : {}),
      };
      supplement.delete(row.id);
      return {...row, properties};
    });
    records.push(...[...supplement.values()].map(featureRecord));
    return {records, version: base.version, atlas, water, photos: atlas.photos || {}, routes: atlas.routes || {}};
  });
}

export function speciesLocalityID(species, record) {
  return ['fish-locality', species, record.country_code, record.waterbody, record.source_url, record.source_locator]
    .map(value => encodeURIComponent(value || '')).join(':');
}

export function speciesRegionID(species, region) {
  return 'fish-region:' + species + ':' + region;
}
