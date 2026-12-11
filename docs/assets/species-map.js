import {element, fetchFile, link} from './common.js';
import {t} from './language.js';

let regionalData;

export function readRegions() {
  regionalData ??= fetchFile('data/species-regions.geojson').then(response => response.json());
  return regionalData;
}

export function addSpeciesEvidence(layer, row, regions) {
  layer.clearLayers();
  if (!row) return;
  const regionalIndex = new Map(row.ranges.map(entry => [entry.region_id, entry]));
  const matched = regions.features.filter(feature => regionalIndex.has(feature.properties.region_id));
  L.geoJSON(matched, {
    style: () => ({color: '#A61B28', fillColor: '#B91C1C', fillOpacity: .16, weight: 1.7, dashArray: '5 4'}),
    onEachFeature: (feature, segment) => {
      const listing = regionalIndex.get(feature.properties.region_id);
      const detail = element('div');
      detail.append(element('strong', feature.properties.name), element('p', `${listing.subbasin_count} ${t('modeled sub-basins')}`), link(listing.source_url, t('Original source')));
      segment.bindPopup(detail);
    },
  }).addTo(layer);
  for (const record of row.locations) {
    if (!record.latitude || !record.longitude || !Number.isFinite(Number(record.latitude)) || !Number.isFinite(Number(record.longitude))) continue;
    const point = L.circleMarker([Number(record.latitude), Number(record.longitude)], {radius: 6.5, weight: 2, color: 'white', fillColor: '#8B1522', fillOpacity: 1});
    const detail = element('div');
    detail.append(element('strong', record.waterbody), element('p', record.precision), link(record.source_url, record.source_locator || t('Original source')));
    point.bindPopup(detail);
    layer.addLayer(point);
  }
}
