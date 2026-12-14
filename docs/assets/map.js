import {loadSpecies, photoPath} from './species-data.js';
import {readRegions} from './species-map.js';
import {atlasKinds as kinds, markerIcon, symbol, locationName, recordSymbol} from './atlas-visual.js';
import {showAtlasDetails} from './atlas-detail.js';
import {riverNetwork} from './atlas-network.js';
import {byId, countries, count, element, fetchFile, link, options, parseCSV, releaseInfo} from './common.js';
import {t} from './language.js';
import {
  featureRecord, normalizePlace as normalize, positioned, readAtlas, riverKey,
  settlementLink, settlementLocation, speciesLocalityID, speciesRegionID, waterLink,
} from './atlas-data.js';

const geographical = {place: 'atlas-places', country: 'Countries', province: 'Provinces and states', basin: 'Mekong basin boundary', river: 'Mekong and tributaries', direction: 'Upstream and downstream'};
const mapKinds = {...kinds, sediment: 'atlas-sediment-stations', gold: 'pressure-gold', rareEarth: 'pressure-rare', mine: 'atlas-other-mines',
  wastewater: 'atlas-wastewater', pleco: 'atlas-pleco-layer', species: 'Species distribution', place: 'atlas-places'};
const layerFor = row => {
  if (row.kind === 'mine' || row.kind === 'station') return recordSymbol(row);
  if (row.kind === 'industry' && /wastewater/i.test(row.properties?.subtype)) return 'wastewater';
  return row.kind;
};
const labelFor = row => mapKinds[layerFor(row)] || geographical[row.kind] || row.kind;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const focusRank = {TH: 0, MM: 1, CN: 2, LA: 3, KH: 4, VN: 5};
const displayCountry = code => t(countries[code] || code || '');
const workspace = byId('map-workspace');
const details = byId('map-detail');
const sidebar = workspace.querySelector('.map-sidebar');
const featureRows = [];
let lastTarget;

const areaStyles = {
  reservoir: {color: '#28669b', fillColor: '#478ec7', weight: 1.2, fillOpacity: .53},
  protected: {color: '#267146', fillColor: '#67a778', weight: 1.2, fillOpacity: .27},
  industry: {color: '#595f77', fillColor: '#747b9a', weight: 1.2, fillOpacity: .26},
  dredging: {color: '#89643b', fillColor: '#d59b54', weight: 1.2, fillOpacity: .28},
  aquaculture: {color: '#28786d', fillColor: '#65a894', weight: 1.05, fillOpacity: .2},
  waste: {color: '#803f83', fillColor: '#af83b3', weight: 1.2, fillOpacity: .28},
};

function geometryStyle({properties: feature}) {
  if (feature.layer === 'river') {
    return {color: feature.river_type === 'mainstem' ? '#04759d' : '#3a8eac', weight: feature.river_type === 'mainstem' ? 3 : 1.35, opacity: .88, interactive: true};
  }
  if (feature.layer === 'basin') return {color: '#267f95', weight: 1.7, dashArray: '7 5', fillColor: '#55a5bf', fillOpacity: .085};
  if (feature.layer === 'country') return {color: '#667487', weight: 1.5, opacity: .72, fill: false};
  return {color: '#94a3b8', weight: .8, opacity: .65, dashArray: '3 3', fill: false};
}

const csv = name => fetchFile('data/' + name + '.csv').then(response => response.text()).then(parseCSV);
const optional = (request, fallback) => request.catch(error => {console.error(error); return fallback;});

async function start() {
  const [release, {records, version, atlas: extended, water, photos, routes}, geometry, places, plecos,
    localities, inventory, fishImages, invasion, integration] = await Promise.all([
    releaseInfo(), readAtlas(), fetchFile('data/map-boundaries.json').then(response => response.json()),
    optional(fetchFile('data/atlas-places.geojson').then(response => response.json()), {features: []}),
    optional(fetchFile('data/loricariid-occurrences.geojson').then(response => response.json()), {features: []}),
    optional(csv('species-distribution'), []), optional(csv('species-inventory'), []),
    optional(fetchFile('data/species-images.json').then(response => response.json()), {}),
    optional(csv('loricariid-catalog-evidence'), []),
    optional(fetchFile('data/atlas-integration-release.json').then(response => response.json()), {}),
  ]);
  const regionCountries = new Set(Object.keys(countries));
  const fishNames = new Map(inventory.map(row => [row.species_id, row]));
  records.push(...places.features.map(featureRecord));
  for (const record of records.filter(row => row.kind === 'specimen' && row.summary?.startsWith('Bagarius vegrandis ·'))) {
    Object.assign(record.properties, {species_id: 'bagarius-vegrandis', scientific_name: 'Bagarius vegrandis', species_photo: fishImages['bagarius-vegrandis']});
  }
  const specimens = new Map();
  for (const row of localities.filter(item => item.latitude && item.longitude)) {
    const id = speciesLocalityID(row.species_id, row);
    const lat = Number(row.latitude), lon = Number(row.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const voucher = records.find(item => item.kind === 'specimen' && item.sourceUrl === row.source_url &&
      item.properties?.species_id === row.species_id && item.country === row.country_code &&
      Math.abs(item.lat - lat) < .00001 && Math.abs(item.lon - lon) < .00001);
    if (voucher) {
      specimens.set(id, voucher);
      continue;
    }
    const taxon = fishNames.get(row.species_id);
    const specimen = {
      id, kind: 'specimen', name: row.waterbody, country: row.country_code, lat, lon, coordinateScope: row.precision,
      evidence: 'atlas-published-locality', sourceUrl: row.source_url, sourceLocator: row.source_locator,
      properties: {species_id: row.species_id, scientific_name: taxon?.scientific_name, species_common: taxon?.english_common_name,
        species_origin: row.origin, species_photo: fishImages[row.species_id]},
    };
    specimens.set(id, specimen);
    records.push(specimen);
  }
  for (const feature of plecos.features) {
    const p = feature.properties;
    if (!regionCountries.has(p.country) || p.origin !== 'non-native') continue;
    const [lon, lat] = feature.geometry.coordinates;
    const status = p.basin_scope === 'mekong' ? invasion.find(row => row.field === 'invasion' && row.country_code === p.country &&
      row.species_id === p.taxon_id) : null;
    records.push({
      id: p.id, kind: 'pleco', name: p.locality || p.scientific_name, country: p.country,
      river: p.basin, lat, lon, evidence: p.evidence_status, sourceUrl: p.source_url, sourceLocator: p.source_locator,
      date: [p.observed_from, p.observed_to !== p.observed_from ? p.observed_to : ''].filter(Boolean).join(' – '),
      coordinateScope: [p.coordinate_precision, p.coordinate_uncertainty_m ? p.coordinate_uncertainty_m + ' m' : ''].filter(Boolean).join(' · '),
      properties: {...p, species_id: fishNames.has(p.taxon_id) ? p.taxon_id : '', species_origin: p.origin, watershed: p.basin,
        species_photo: fishImages[p.taxon_id], species_invasion: status,
        species_scope: p.basin_scope, source_license: p.license, source_attribution: p.source_credit},
    });
  }
  function showVersions() {
    const labels = [extended.unavailable ? t('atlas-limited') : 'Atlas v' + (integration.version || extended.atlas_version), t('Dataset') + ' v' + version];
    if (water.version) labels.push(t('wq-extension') + ' v' + water.version);
    byId('atlas-release').textContent = labels.join(' · ');
  }
  showVersions();
  if (version !== release.version) throw new Error('Map index version mismatch');
  const map = L.map('basin-map', {scrollWheelZoom: false, minZoom: 3, maxZoom: 18, zoomSnap: .25, preferCanvas: true, zoomAnimation: !reduced.matches});
  const basinBounds = L.latLngBounds([[9.1, 94.5], [33.8, 110.6]]);
  const reset = () => map.fitBounds(basinBounds, {padding: [16, 18], animate: !reduced.matches});
  reset();
  L.control.scale({position: 'bottomright', imperial: false}).addTo(map);
  const standard = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxNativeZoom: 19, zIndex: 1, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  });
  const satellite = L.tileLayer('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg', {
    maxNativeZoom: 14, zIndex: 1, attribution: '<a href="https://cloudless.eox.at/">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)',
  });
  const terrain = L.imageOverlay('assets/mekong-relief.webp', [[-5, 67], [46, 134]], {
    alt: 'Natural Earth generalized shaded relief of Southeast Asia',
    attribution: '<a href="https://www.naturalearthdata.com/downloads/50m-raster-data/50m-shaded-relief/">Natural Earth shaded relief</a>',
    pane: 'tilePane', zIndex: 0,
  }).addTo(map);
  const tileStatus = byId('tile-status');
  for (const tiles of [standard, satellite]) {
    let failed = false;
    tiles.on('loading', () => {failed = false;});
    tiles.on('tileerror', () => {
      if (!map.hasLayer(tiles)) return;
      failed = true;
      tileStatus.hidden = false;
      tileStatus.textContent = t('atlas-tile-error');
    });
    tiles.on('load', () => {
      if (failed || !map.hasLayer(tiles)) return;
      tileStatus.hidden = true;
    });
  }
  standard.addTo(map);

  const clusters = Object.fromEntries(Object.keys(mapKinds).filter(kind => kind !== 'species').map(kind => [kind, L.markerClusterGroup({
    showCoverageOnHover: false, maxClusterRadius: 42, animate: !reduced.matches,
    iconCreateFunction: cluster => L.divIcon({className: `map-cluster ${kind}`, html: String(cluster.getChildCount()), iconSize: [34, 34]}),
  })]));
  const geoLayers = Object.fromEntries(Object.keys(geographical).filter(key => key !== 'place').map(key => [key, L.featureGroup()]));
  const markers = new Map();
  const shapes = new Map();
  let selected = null;
  const lookup = new Map(records.map(row => [row.id, row]));
  for (const [id, row] of specimens) lookup.set(id, row);
  const detailOptions = {photos, routes, choose: {lookup: id => lookup.get(id), open: choose, country: displayCountry, kinds},
    nearby: row => {
      if (!positioned(row)) return [];
      const origin = L.latLng(row.lat, row.lon);
      return [...new Set(lookup.values())].filter(candidate => candidate.id !== row.id && positioned(candidate) &&
        ['station', 'fish', 'specimen', 'species', 'pleco', 'mine', 'dam', 'industry', 'infrastructure'].includes(candidate.kind))
        .map(candidate => ({row: candidate, km: origin.distanceTo([candidate.lat, candidate.lon]) / 1000}))
        .filter(item => item.km <= 25).sort((a, b) => a.km - b.km);
    },
  };

  function showDetails(row) {
    showAtlasDetails(row, {...detailOptions, category: labelFor(row)});
    const analytics = byId('map-view-analytics');
    const view = ['dam', 'reservoir'].includes(row.kind) ? 'hydrology' : row.kind === 'incident' ? 'events' : '';
    analytics.parentElement.hidden = row.kind !== 'station' && !view && !routes[row.id]?.some(route => lookup.get(route.id)?.kind === 'station');
    analytics.href = waterLink(row.id, view, '', row.matrix);
    const buildings = byId('map-view-buildings'), location = settlementLocation(row);
    buildings.parentElement.hidden = !location;
    buildings.dataset.i18n = location === 'area' ? 'atlas-settlement-report-area' : 'atlas-settlement-view';
    buildings.textContent = t(buildings.dataset.i18n);
    if (location) buildings.href = settlementLink(row);
  }

  function updateSidebar() {
    sidebar.hidden = !selected && !byId('location-query').value.trim();
    workspace.classList.toggle('has-sidebar', !sidebar.hidden);
  }

  function show(row) {
    selected = row;
    updateSidebar();
    showDetails(row);
    syncURL();
    network.draw(row, (routes[row.id] || []).filter(entry => entry.direction === 'downstream'));
    if (workspace.clientWidth < 760) {
      details.scrollIntoView({block: 'nearest', behavior: reduced.matches ? 'instant' : 'smooth'});
    }
  }

  const areaCategories = ['reservoir', 'protected', 'agriculture', 'industry', 'dredging', 'waste', 'aquaculture'];
  const areas = Object.fromEntries(areaCategories.map(kind => [kind, L.featureGroup()]));
  for (const row of records) {
    if (row.feature?.geometry && row.feature.geometry.type !== 'Point') {
      if (!areas[row.kind]) continue;
      const style = row.kind === 'agriculture'
        ? {color: '#a15280', fillColor: '#a02d71', weight: .55, fillOpacity: .10 + row.properties.cropland_sample_fraction * .71}
        : areaStyles[row.kind];
      const shape = L.geoJSON(row.feature, {style});
      shape.bindTooltip(element('span', row.name));
      shape.on('click', () => {lastTarget = byId('basin-map'); show(row);});
      shapes.set(row.id, shape);
      areas[row.kind].addLayer(shape);
      continue;
    }
    if (!positioned(row)) continue;
    const marker = L.marker([row.lat, row.lon], {title: locationName(row), alt: locationName(row), icon: markerIcon(recordSymbol(row))});
    marker.bindTooltip(element('span', locationName(row)));
    marker.on('click', () => {lastTarget = marker.getElement(); show(row);});
    markers.set(row.id, marker);
    clusters[layerFor(row)].addLayer(marker);
  }
  const geographyAliases = new Map();
  for (const [index, feature] of geometry.features.entries()) {
    const p = feature.properties;
    const row = {
      id: ['geography', p.layer, p.country_code || '', p.name, p.source_id].map(value => encodeURIComponent(value || '')).join(':'),
      kind: p.layer, name: p.name, country: p.country_code, feature,
      sourceUrl: p.source_url, context: p.context, aliases: p.aliases || [],
    };
    featureRows.push(row);
    lookup.set(row.id, row);
    geographyAliases.set(`geography-${index}`, row.id);
    const shape = L.geoJSON(feature, {
      style: geometryStyle,
      pointToLayer: (point, coords) => L.marker(coords, {icon: markerIcon('direction'), title: point.properties.name}),
    });
    if (p.layer === 'direction' || p.layer === 'river') shape.bindTooltip(element('span', p.name));
    shape.on('click', () => show(row));
    shapes.set(row.id, shape);
    geoLayers[p.layer].addLayer(shape);
  }
  const landCover = L.tileLayer.wms('https://titiler.terrascope.be/wms', {
    layers: 'esa-worldcover-map-10m-2021-v2_map', version: '1.3.0', uppercase: true, time: '2021-01-01', format: 'image/png', transparent: true, opacity: .56,
    attribution: '© <a href="https://esa-worldcover.org/en/data-access">ESA WorldCover project 2021</a> / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium',
  });
  landCover.on('tileerror', () => {tileStatus.hidden = false; tileStatus.textContent = t('atlas-land-error');});
  const cropLayer = L.layerGroup();
  function cropDetail() {
    cropLayer.clearLayers();
    cropLayer.addLayer(areas.agriculture.getLayers().length && map.getZoom() < 9 ? areas.agriculture : landCover);
  }
  map.on('zoomend', () => {if (map.hasLayer(cropLayer)) {cropDetail(); renderLegend();}});
  const layers = {...clusters, ...geoLayers, reservoir: areas.reservoir,
    protected: L.featureGroup([clusters.protected, areas.protected]), species: L.featureGroup(), agriculture: cropLayer};
  for (const kind of ['industry', 'dredging', 'waste', 'aquaculture']) layers[kind] = L.featureGroup([clusters[kind], areas[kind]]);
  const network = riverNetwork(map, {
    open: row => {lastTarget = byId('basin-map'); show(row); byId('map-detail-title').focus({preventScroll: true});},
    add: (row, layer) => {lookup.set(row.id, row); shapes.set(row.id, layer);},
    routes,
    error: () => {tileStatus.hidden = false; tileStatus.textContent = t('atlas-flow-error');},
  });
  const mapState = new URLSearchParams(location.search);
  const speciesSelect = byId('map-species');
  const speciesControl = byId('map-species-control');
  const speciesStatus = byId('map-species-status');
  const speciesOrigin = byId('map-species-origin');
  const plecoScope = byId('map-pleco-scope');
  const speciesToggle = document.querySelector('#layer-selector input[value=species]');
  let speciesData;
  let speciesRow;
  const speciesRecords = new Map();

  function syncURL() {
    const url = new URL(location.href);
    if (selected) url.searchParams.set('feature', selected.id);
    else url.searchParams.delete('feature');
    if (speciesToggle.checked && speciesRow) {
      url.searchParams.set('species', speciesRow.id);
      if (speciesOrigin.value) url.searchParams.set('origin', speciesOrigin.value);
      else url.searchParams.delete('origin');
    } else {
      url.searchParams.delete('species');
      url.searchParams.delete('origin');
    }
    history.replaceState(null, '', url);
  }

  function drawSpecies(regions) {
    const layer = layers.species;
    layer.clearLayers();
    for (const id of speciesRecords.keys()) {
      if (lookup.get(id) === speciesRecords.get(id)) lookup.delete(id);
      shapes.delete(id);
    }
    speciesRecords.clear();
    if (!speciesRow) return;
    const taxon = speciesRow;
    const p = {species_id: taxon.id, scientific_name: taxon.scientific, species_common: taxon.common,
      species_photo: photoPath(taxon.photo) ? taxon.photo : null};
    const add = (row, shape) => {
      speciesRecords.set(row.id, row);
      lookup.set(row.id, row);
      if (!shape) return;
      shapes.set(row.id, shape);
      shape.bindTooltip(element('span', row.name));
      shape.on('click', () => {lastTarget = shape.getElement?.() || byId('basin-map'); show(row);});
      layer.addLayer(shape);
    };
    if (!speciesOrigin.value && !country.value && !river.value) {
      const byRegion = new Map(taxon.ranges.map(row => [row.region_id, row]));
      for (const feature of regions.features) {
        const record = byRegion.get(feature.properties.region_id);
        if (!record) continue;
        const region = feature.properties.name;
        add({id: speciesRegionID(taxon.id, record.region_id), kind: 'species', name: region, feature,
          coordinateScope: t('atlas-modeled-region'), sourceUrl: record.source_url, sourceLocator: record.source_locator,
          evidence: record.verification_status, properties: p},
        L.geoJSON(feature, {style: {color: '#a61b28', weight: 1.7, fillOpacity: .17, dashArray: '5 4'}}));
      }
    }
    for (const record of taxon.locations) {
      const origin = /^native\b/i.test(record.origin) ? 'native' : /^(introduced|non-native)\b/i.test(record.origin) ? 'non-native' : '';
      if (speciesOrigin.value && origin !== speciesOrigin.value) continue;
      const lat = record.latitude ? Number(record.latitude) : null, lon = record.longitude ? Number(record.longitude) : null;
      const id = speciesLocalityID(taxon.id, record);
      const verified = specimens.get(id);
      if (verified) {
        lookup.set(id, verified);
        const marker = L.marker([lat, lon], {icon: markerIcon('specimen'), title: verified.name});
        marker.on('click', () => show(verified));
        if (!map.hasLayer(layers.specimen) && matchesFilters(verified)) layer.addLayer(marker);
        continue;
      }
      const row = {id, kind: 'species', name: record.waterbody, country: record.country_code, river: record.waterbody,
        lat, lon, coordinateScope: record.precision, evidence: 'atlas-published-locality', sourceUrl: record.source_url,
        sourceLocator: record.source_locator, properties: {...p, species_origin: record.origin}};
      if (!matchesFilters(row)) continue;
      add(row, positioned(row) ? L.featureGroup([L.marker([lat, lon], {icon: markerIcon('specimen'), title: row.name})]) : null);
    }
  }

  async function updateSpecies(focus) {
    if (!speciesToggle.checked) return;
    speciesStatus.hidden = false;
    speciesStatus.textContent = t('Loading species distribution…');
    try {
      const [{index}, regions] = await (speciesData ??= Promise.all([loadSpecies(), readRegions()]));
      if (!speciesToggle.checked) return;
      const choices = [...index.values()].filter(row => row.ranges.length || row.locations.length)
        .sort((a, b) => a.scientific.localeCompare(b.scientific));
      const previous = speciesSelect.value || mapState.get('species') || '';
      speciesSelect.replaceChildren(new Option(t('Choose a species'), ''));
      for (const row of choices) speciesSelect.add(new Option(row.scientific, row.id));
      if (choices.some(row => row.id === previous)) speciesSelect.value = previous;
      speciesRow = index.get(speciesSelect.value);
      drawSpecies(regions);
      speciesStatus.textContent = speciesRow
        ? t('Shading shows modeled ecoregions. Dots show published locality coordinates.')
        : t('Select a species with mapped evidence.');
      if (focus && speciesRow && layers.species.getBounds().isValid()) {
        map.fitBounds(layers.species.getBounds(), {padding: [16, 16], maxZoom: 9});
      }
      render();
    } catch (error) {
      console.error(error);
      speciesStatus.textContent = t('Species distribution could not load.');
    }
  }
  speciesSelect.addEventListener('change', () => {
    mapState.delete('species');
    if (selected?.kind === 'species') closeDetails(false);
    updateSpecies(true).then(syncURL);
  });
  speciesOrigin.value = mapState.get('origin') || '';
  speciesOrigin.addEventListener('change', () => updateSpecies(true).then(syncURL));
  if (mapState.has('species')) speciesToggle.checked = true;
  const toggles = [...document.querySelectorAll('#layer-selector input[type=checkbox]')];
  const legendLayers = new Set(['basin', 'river']);

  function displayLayer(layer, on) {
    if (on && layer === 'agriculture') cropDetail();
    if (on) layers[layer].addTo(map);
    else map.removeLayer(layers[layer]);
    renderLegend();
    if (layer === 'direction') network.visible(on).then(() => network.draw(selected, routes[selected?.id]));
    if (layer === 'pleco') byId('map-pleco-control').hidden = !on;
    if (layer === 'species') {
      speciesControl.hidden = !on;
      speciesStatus.hidden = !on;
      if (on) {
        map.attributionControl.addAttribution('<a href="https://doi.org/10.5281/zenodo.15273072">Sun et al. / HydroBASINS</a>');
        if (!mapState.has('species')) updateSpecies(false).then(syncURL);
      } else map.attributionControl.removeAttribution('<a href="https://doi.org/10.5281/zenodo.15273072">Sun et al. / HydroBASINS</a>');
    }
  }
  function renderLegend() {
    const legend = byId('atlas-symbols');
    const focusedLayer = legend.querySelector('button:focus')?.dataset.layer;
    const scrollTop = legend.scrollTop;
    const entries = [];
    let focus;
    for (const item of toggles) {
      const kind = item.value;
      const interactive = legendLayers.has(kind);
      if (!item.checked && !interactive) continue;
      const key = kind === 'agriculture'
        ? cropLayer.hasLayer(areas.agriculture) ? 'atlas-crop-grid-key' : 'atlas-cropland-key'
        : mapKinds[kind] || geographical[kind];
      if (!key || ['country', 'province'].includes(kind)) continue;
      const row = element(interactive ? 'button' : 'span', null, 'atlas-legend-entry');
      if (interactive) {
        row.type = 'button';
        row.dataset.layer = kind;
        row.setAttribute('aria-pressed', String(item.checked));
        row.addEventListener('click', () => item.click());
        if (kind === focusedLayer) focus = row;
      }
      const mark = element('span');
      mark.innerHTML = symbol(kind) || `<i class="atlas-line-key ${kind}" aria-hidden="true"></i>`;
      row.append(mark, document.createTextNode(t(key)));
      entries.push(row);
    }
    legend.replaceChildren(...entries);
    legend.scrollTop = scrollTop;
    focus?.focus({preventScroll: true});
  }

  for (const toggle of toggles) {
    displayLayer(toggle.value, toggle.checked);
    toggle.addEventListener('change', () => {
      displayLayer(toggle.value, toggle.checked);
      if (toggle.value === 'specimen' && speciesToggle.checked) updateSpecies(false);
      if (!toggle.checked && selected && layerFor(selected) === toggle.value) closeDetails(false);
      syncURL();
    });
  }
  const basemaps = {standard, terrain, satellite};
  for (const radio of document.querySelectorAll('[name=basemap]')) {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      map.removeLayer(standard);
      map.removeLayer(satellite);
      if (radio.value !== 'terrain') basemaps[radio.value].addTo(map);
      if (map.hasLayer(landCover)) landCover.bringToFront();
      tileStatus.hidden = true;
    });
  }

  function choose(row, button) {
    lastTarget = button;
    for (const marker of markers.values()) marker.closeTooltip();
    if (!matchesFilters(row)) {
      country.value = '';
      refreshRivers();
      river.value = '';
      if (row.kind === 'pleco') plecoScope.value = '';
      filterRecords();
    }
    selected = row;
    updateSidebar();
    map.invalidateSize({pan: false, animate: false});
    if (markers.has(row.id) || shapes.has(row.id)) {
      const toggle = toggles.find(item => item.value === layerFor(row));
      if (toggle && !toggle.checked) {
        toggle.checked = true;
        displayLayer(layerFor(row), true);
        if (row.kind === 'specimen' && speciesToggle.checked) updateSpecies(false);
      }
      if (markers.has(row.id)) {
        const marker = markers.get(row.id);
        map.setView(marker.getLatLng(), row.coordinateType === 'reported-area' ? 11 : row.kind === 'mine' ? 13 : 14, {animate: !reduced.matches});
        clusters[layerFor(row)].zoomToShowLayer(marker, () => marker.openTooltip());
      } else {
        const bounds = shapes.get(row.id).getBounds();
        if (bounds.isValid()) map.fitBounds(bounds, {maxZoom: row.kind === 'agriculture' ? 8 : 11, padding: [24, 24], animate: !reduced.matches});
      }
    }
    show(row);
    byId('map-detail-title').focus({preventScroll: true});
  }

  const query = byId('location-query');
  query.setAttribute('aria-label', t('atlas-search'));
  if (mapState.has('location')) query.value = mapState.get('location');
  const results = byId('map-results');
  const country = byId('atlas-country'), river = byId('atlas-river');
  const searchRecords = [...records].sort((a, b) => (focusRank[a.country] ?? 99) - (focusRank[b.country] ?? 99) || a.name.localeCompare(b.name));
  const countryMatch = row => !country.value || (row.countries || [row.country]).includes(country.value);
  const matchesFilters = row => countryMatch(row) && (!river.value || riverKey(row.river) === river.value ||
    row.kind === 'river' && riverKey(row.name) === river.value) &&
    (row.kind !== 'pleco' || !plecoScope.value || row.properties?.species_scope === plecoScope.value);
  const hasPosition = row => positioned(row) || Boolean(row.feature?.geometry);

  function refreshRivers() {
    const names = new Map();
    for (const row of records.filter(countryMatch)) {
      const key = riverKey(row.river);
      if (key && !names.has(key)) names.set(key, {mekong: 'Mekong / Lancang', kok: 'Kok', 'sai–ruak': 'Sai–Ruak'}[key] || row.river);
    }
    options(river, [...names].sort((a, b) => a[1].localeCompare(b[1])), {all: 'atlas-all-rivers'});
  }

  function filterRecords() {
    for (const [kind, cluster] of Object.entries(clusters)) {
      cluster.clearLayers();
      const active = records.filter(row => layerFor(row) === kind && markers.has(row.id) && matchesFilters(row));
      cluster.addLayers(active.map(row => markers.get(row.id)));
    }
    for (const [kind, group] of Object.entries(areas)) {
      group.clearLayers();
      for (const row of records.filter(row => row.kind === kind && !positioned(row) && shapes.has(row.id) && matchesFilters(row))) group.addLayer(shapes.get(row.id));
    }
    if (map.hasLayer(cropLayer)) cropDetail();
    render();
  }

  function render() {
    updateSidebar();
    const terms = normalize(query.value.trim()).split(/\s+/).filter(Boolean);
    const enabled = new Set(toggles.filter(input => input.checked).map(input => input.value));
    const selectedSpecies = speciesToggle.checked ? [...speciesRecords.values()] : [];
    const searchable = [...searchRecords, ...selectedSpecies];
    const found = (terms.length ? [...searchable, ...featureRows] : searchable.filter(row => enabled.has(layerFor(row)))).filter(row => {
      if (!matchesFilters(row)) return false;
      const index = normalize([row.name, row.nameAsReported, row.id, row.river, row.province, row.properties?.subtype,
        row.properties?.watershed, row.properties?.township, row.properties?.district, row.properties?.city,
        row.properties?.village, row.properties?.commune, row.properties?.local_admin_name,
        row.properties?.scientific_name, row.properties?.species_common, row.properties?.species_scope,
        countries[row.country], displayCountry(row.country), ...(row.aliases || []), ...(row.properties?.aliases || [])].filter(Boolean).join(' '));
      return terms.every(term => index.includes(term));
    });
    if (terms.length) {
      const phrase = terms.join(' ');
      const priority = row => {
        const name = normalize(row.name);
        return name === phrase ? 0 : name.startsWith(phrase) ? 1 : name.includes(phrase) ? 2 : 3;
      };
      found.sort((a, b) => priority(a) - priority(b));
    }
    const mapped = found.filter(hasPosition).length;
    byId('map-report').textContent = terms.length
      ? `${count(found.length)} ${t('Matching locations')}${found.length > 24 ? ` · ${t('First 24 shown')}` : ''}`
      : `${count(mapped)} ${t('with map positions')} · ${count(found.length - mapped)} ${t('without coordinates')}${found.length > 24 ? ` · ${t('First 24 shown')}` : ''}`;
    results.replaceChildren();
    for (const row of found.slice(0, 24)) {
      const button = element('button', locationName(row), 'map-result');
      button.type = 'button';
      const tag = t(row.kind === 'fish' ? row.evidence : labelFor(row));
      const note = [tag, displayCountry(row.country), row.kind in kinds && !hasPosition(row) ? t('Coordinates unavailable') : ''].filter(Boolean).join(' · ');
      button.append(element('span', note, 'subline'));
      button.addEventListener('click', () => choose(row, button));
      results.append(button);
    }
    if (!found.length) results.append(element('p', t('No matching places or source records.'), 'subline'));
  }
  options(country, Object.entries(countries), {all: 'All countries'});
  refreshRivers();
  function scopeChanged() {
    if (selected && !matchesFilters(selected)) closeDetails(false);
    filterRecords();
    if (speciesToggle.checked) updateSpecies(false);
  }
  country.addEventListener('change', () => {refreshRivers(); scopeChanged();});
  river.addEventListener('change', scopeChanged);
  plecoScope.addEventListener('change', scopeChanged);
  for (const toggle of toggles) toggle.addEventListener('change', render);
  query.addEventListener('input', () => {if (selected) closeDetails(false); render();});
  byId('location-search').addEventListener('submit', event => {
    event.preventDefault();
    if (selected) closeDetails(false);
    results.querySelector('button')?.focus();
  });
  byId('map-reset').addEventListener('click', reset);
  function closeDetails(restore = true) {
    markers.get(selected?.id)?.closeTooltip();
    details.hidden = true;
    selected = null;
    updateSidebar();
    network.draw(null);
    syncURL();
    if (restore) (lastTarget?.isConnected ? lastTarget : byId('location-query')).focus({preventScroll: true});
  }
  byId('map-detail-close').addEventListener('click', () => closeDetails());

  const fullscreen = byId('map-fullscreen');
  const expanded = () => document.fullscreenElement === workspace || workspace.classList.contains('map-expanded');
  function syncFull() {
    fullscreen.textContent = t(expanded() ? 'Exit fullscreen' : 'Fullscreen');
    fullscreen.setAttribute('aria-pressed', String(expanded()));
    if (expanded()) map.scrollWheelZoom.enable();
    else map.scrollWheelZoom.disable();
    requestAnimationFrame(() => map.invalidateSize());
  }
  fullscreen.addEventListener('click', async () => {
    if (document.fullscreenElement === workspace) await document.exitFullscreen();
    else if (workspace.classList.contains('map-expanded')) workspace.classList.remove('map-expanded');
    else {
      try {
        if (!workspace.requestFullscreen) throw new Error('Fullscreen unsupported');
        await workspace.requestFullscreen();
      } catch { workspace.classList.add('map-expanded'); }
    }
    syncFull();
  });
  document.addEventListener('fullscreenchange', syncFull);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && workspace.classList.contains('map-expanded')) {
      workspace.classList.remove('map-expanded');
      syncFull();
      fullscreen.focus();
    } else if (event.key === 'Escape' && selected) closeDetails();
  });
  document.addEventListener('mekong-language', () => {
    options(country, Object.entries(countries), {all: 'All countries'});
    refreshRivers();
    query.setAttribute('aria-label', t('atlas-search'));
    showVersions();
    render();
    renderLegend();
    if (selected) showDetails(selected);
    syncFull();
    if (speciesToggle.checked) updateSpecies(false);
  });
  new ResizeObserver(() => map.invalidateSize({pan: false})).observe(byId('basin-map'));

  const credits = byId('map-credits');
  credits.append(
    link('https://www.naturalearthdata.com/about/terms-of-use/', 'Made with Natural Earth'),
    ' · ', link(geometry.sources.basin.source_url, 'World Bank Major River Basins (CC BY 4.0)'),
    ' · ', link(geometry.sources['gms-rivers'].source_url, 'ADB / EOC and FAO via Open Development Mekong (CC BY 4.0)'),
    ' · ', link('https://www.geonames.org/about.html', 'GeoNames (CC BY 4.0)'),
    ' · ', link('https://doi.org/10.6084/m9.figshare.25988293.v1', 'Global Dam Watch (CC BY 4.0)'),
    ' · ', link('https://www.stimson.org/2025/mining-in-mainland-southeast-asia-river-basins-dashboard/', 'Stimson Center'),
    ' · ', link('https://doi.org/10.6084/m9.figshare.14847786.v1', 'HydroWASTE (CC BY 4.0)'),
    ' · ', link('https://zenodo.org/records/15299138', 'SWORD v17b (CC BY 4.0)'),
    ' · ', link(new URL('fish.html#pleco-occurrence', location.href), 'Suckermouth catfish records and credits'),
  );
  const requestedFeature = mapState.get('feature');
  if (mapState.has('species')) await updateSpecies(!requestedFeature);
  if (requestedFeature?.startsWith('reach-')) {
    toggles.find(item => item.value === 'direction').checked = true;
    displayLayer('direction', true);
    await network.visible(true);
  }
  const initial = lookup.get(geographyAliases.get(requestedFeature) || requestedFeature);
  if (initial) choose(initial, query);
  else if (requestedFeature) {
    sidebar.hidden = false;
    workspace.classList.add('has-sidebar');
    byId('map-report').textContent = t('atlas-feature-missing');
  }
  if (!requestedFeature || initial) render();
  syncFull();

}

if (['#water-analytics', '#environmental-activity', '#environmental-impact', '#water-sources'].includes(location.hash)) {
  location.replace('water-quality.html' + location.search + location.hash);
} else {
  start().catch(error => {
    console.error(error);
    sidebar.hidden = false;
    workspace.classList.add('has-sidebar');
    byId('map-report').textContent = t('The map could not load. The geographic data are available below.');
  });
}
