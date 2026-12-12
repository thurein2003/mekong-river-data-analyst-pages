import {loadSpecies} from './species-data.js';
import {addSpeciesEvidence, readRegions} from './species-map.js';
import {atlasKinds as kinds, markerIcon, symbol, locationName, recordSymbol} from './atlas-visual.js';
import {showAtlasDetails} from './atlas-detail.js';
import {riverNetwork} from './atlas-network.js';
import {byId, countries, count, element, fetchFile, link, options, releaseInfo} from './common.js';
import {t} from './language.js';

const geographical = {country: 'Countries', province: 'Provinces and states', basin: 'Mekong basin boundary', river: 'Mekong and tributaries', direction: 'Upstream and downstream'};
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const focusRank = {TH: 0, MM: 1, CN: 2, LA: 3, KH: 4, VN: 5};
const normalize = value => value.normalize('NFKC').toLocaleLowerCase();
const positioned = row => Number.isFinite(row.lat) && Number.isFinite(row.lon);
const displayCountry = code => t(countries[code] || code || '');
const workspace = byId('map-workspace');
const details = byId('map-detail');
const sidebar = workspace.querySelector('.map-sidebar');
const launchDashboard = settings => import('./water-dashboard.js').then(module => module.startWaterDashboard(settings));
const featureRows = [];
let lastTarget;

function atlasRow(feature) {
  const p = feature.properties;
  const [lon, lat] = feature.geometry?.type === 'Point' ? feature.geometry.coordinates : [null, null];
  return {
    id: p.id, kind: p.category, name: p.name, nameAsReported: p.local_name,
    country: p.country, countries: (p.country_codes || p.country).split('|').filter(Boolean),
    province: p.province, river: p.river, date: p.reported_date, evidence: p.evidence_status,
    summary: p.description, sourceUrl: p.source_url, sourceLocator: p.source_locator,
    coordinateScope: p.coordinate_accuracy, lat, lon, feature, properties: p,
  };
}

function riverKey(value = '') {
  const key = normalize(value.trim().replace(/\s*\((?:Thailand|Myanmar|China|Laos|Cambodia|Viet ?Nam)\)$/i, '').replace(/ river$/i, ''));
  if (['mekong', 'mekong main stem', 'lancang', 'lacang', 'lancang jiang', 'lancang (mekong)', 'mekong / lancang', 'lancang / mekong'].includes(key)) return 'mekong';
  if (['kok', 'mae kok', 'nam kok'].includes(key)) return 'kok';
  if (['sai', 'sai-ruak', 'sai / ruak', 'ruak'].includes(key)) return 'sai–ruak';
  return key;
}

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

async function start() {
  const atlas = fetchFile('data/atlas-features.geojson').then(response => response.json()).catch(error => {
    console.error(error);
    return {features: [], photos: {}, routes: {}, unavailable: true};
  });
  const supplement = fetchFile('data/water-features.geojson').then(response => response.json()).catch(() => ({features: []}));
  const [release, {records: verified, version}, geometry, extended, water] = await Promise.all([
    releaseInfo(),
    fetchFile('data/map-records.json').then(response => response.json()),
    fetchFile('data/map-boundaries.json').then(response => response.json()), atlas, supplement,
  ]);
  const byAtlasId = new Map(extended.features.map(feature => [feature.properties.id, feature]));
  const existing = new Set(verified.map(row => row.id));
  const sediment = new Set(water.sediment_station_ids || []);
  const legacy = verified.map(row => ({...row, properties: {
    ...byAtlasId.get(row.id)?.properties, ...(sediment.has(row.id) ? {sample_matrices: 'surface_water|sediment'} : {}),
  }}));
  const extra = [...extended.features, ...water.features].filter(feature => !existing.has(feature.properties.id));
  const records = [...legacy, ...extra.map(atlasRow)];
  const photos = extended.photos || {};
  const routes = extended.routes || {};
  function showVersions() {
    const labels = [extended.unavailable ? t('atlas-limited') : 'Atlas v' + extended.atlas_version, t('Dataset') + ' v' + version];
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
    maxNativeZoom: 19, zIndex: 1, opacity: 0, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  });
  const satellite = L.tileLayer('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg', {
    maxNativeZoom: 14, zIndex: 1, opacity: 0, attribution: '<a href="https://cloudless.eox.at/">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)',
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
      tiles.setOpacity(0);
      tileStatus.hidden = false;
      tileStatus.textContent = t('atlas-tile-error');
    });
    tiles.on('load', () => {
      if (failed || !map.hasLayer(tiles)) return;
      tiles.setOpacity(1);
      tileStatus.hidden = true;
    });
  }
  standard.addTo(map);

  const clusters = Object.fromEntries(Object.keys(kinds).map(kind => [kind, L.markerClusterGroup({
    showCoverageOnHover: false, maxClusterRadius: 42, animate: !reduced.matches,
    iconCreateFunction: cluster => L.divIcon({className: `map-cluster ${kind}`, html: String(cluster.getChildCount()), iconSize: [34, 34]}),
  })]));
  const geoLayers = Object.fromEntries(Object.keys(geographical).map(key => [key, L.featureGroup()]));
  const markers = new Map();
  const shapes = new Map();
  let selected = null;
  const lookup = new Map(records.map(row => [row.id, row]));
  const detailOptions = {photos, routes, choose: {lookup: id => lookup.get(id), open: choose, country: displayCountry, kinds}};

  function showDetails(row) {
    showAtlasDetails(row, {...detailOptions, category: kinds[row.kind] || geographical[row.kind] || row.kind});
  }

  function updateSidebar() {
    sidebar.hidden = !selected && !byId('location-query').value.trim();
    workspace.classList.toggle('has-sidebar', !sidebar.hidden);
  }

  function show(row) {
    selected = row;
    updateSidebar();
    showDetails(row);
    workspace.dispatchEvent(new Event('atlas-scope'));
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
    clusters[row.kind].addLayer(marker);
  }
  for (const [index, feature] of geometry.features.entries()) {
    const p = feature.properties;
    const row = {
      id: `geography-${index}`, kind: p.layer, name: p.name, country: p.country_code,
      sourceUrl: p.source_url, context: p.context, aliases: p.aliases || [],
    };
    featureRows.push(row);
    lookup.set(row.id, row);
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
  const speciesCaption = byId('map-species-caption');
  const speciesToggle = document.querySelector('#layer-selector input[value=species]');
  let speciesData;
  let speciesRow;

  async function updateSpecies(focus) {
    if (!speciesToggle.checked) return;
    speciesStatus.hidden = false;
    speciesStatus.textContent = t('Loading species distribution…');
    try {
      const [{index}, regions] = await (speciesData ??= Promise.all([loadSpecies(), readRegions()]));
      if (!speciesToggle.checked) return;
      const choices = [...index.values()].filter(row => row.ranges.length || row.locations.some(site => site.latitude && site.longitude))
        .sort((a, b) => a.scientific.localeCompare(b.scientific));
      const previous = speciesSelect.value || mapState.get('species') || '';
      speciesSelect.replaceChildren(new Option(t('Choose a species'), ''));
      for (const row of choices) speciesSelect.add(new Option(row.scientific, row.id));
      if (choices.some(row => row.id === previous)) speciesSelect.value = previous;
      speciesRow = index.get(speciesSelect.value);
      addSpeciesEvidence(layers.species, speciesRow, regions);
      speciesStatus.textContent = speciesRow
        ? t('Shading shows modeled ecoregions. Dots show published locality coordinates.')
        : t('Select a species with mapped evidence.');
      speciesCaption.replaceChildren();
      speciesCaption.hidden = !speciesRow;
      if (speciesRow) {
        const profile = element('a', speciesRow.scientific);
        profile.href = `species.html?id=${encodeURIComponent(speciesRow.id)}`;
        speciesCaption.append(profile, ' · ', speciesStatus.textContent);
      }
      if (focus && speciesRow && layers.species.getBounds().isValid()) {
        map.fitBounds(layers.species.getBounds(), {padding: [16, 16], maxZoom: 9});
      }
    } catch (error) {
      console.error(error);
      speciesStatus.textContent = t('Species distribution could not load.');
    }
  }
  speciesSelect.addEventListener('change', () => {
    mapState.delete('species');
    updateSpecies(true);
  });
  if (mapState.has('species')) speciesToggle.checked = true;
  const toggles = [...document.querySelectorAll('#layer-selector input[type=checkbox]')];

  function displayLayer(layer, on) {
    if (on && layer === 'agriculture') cropDetail();
    if (on) layers[layer].addTo(map);
    else map.removeLayer(layers[layer]);
    renderLegend();
    if (layer === 'direction') network.visible(on).then(() => network.draw(selected, routes[selected?.id]));
    if (layer === 'species') {
      speciesControl.hidden = !on;
      speciesStatus.hidden = !on;
      if (!on) speciesCaption.hidden = true;
      if (on) {
        map.attributionControl.addAttribution('<a href="https://doi.org/10.5281/zenodo.15273072">Sun et al. / HydroBASINS</a>');
        updateSpecies(mapState.has('species'));
      } else map.attributionControl.removeAttribution('<a href="https://doi.org/10.5281/zenodo.15273072">Sun et al. / HydroBASINS</a>');
    }
  }
  function renderLegend() {
    const legend = byId('atlas-symbols');
    legend.replaceChildren();
    for (const item of toggles.filter(input => input.checked)) {
      const kind = item.value;
      const key = kind === 'agriculture'
        ? cropLayer.hasLayer(areas.agriculture) ? 'atlas-crop-grid-key' : 'atlas-cropland-key'
        : kinds[kind] || geographical[kind];
      if (!key || ['country', 'province'].includes(kind)) continue;
      const row = element('span');
      const mark = element('span');
      mark.innerHTML = symbol(kind) || `<i class="atlas-line-key ${kind}" aria-hidden="true"></i>`;
      row.append(mark, document.createTextNode(t(key)));
      legend.append(row);
      const subtypes = {station: ['sediment'], mine: ['gold', 'rareEarth']};
      for (const subtype of subtypes[kind] || []) {
        const subrow = element('span', null, 'atlas-legend-subtype');
        const icon = element('span');
        icon.innerHTML = symbol(subtype);
        subrow.append(icon, document.createTextNode(t('wq-' + subtype)));
        legend.append(subrow);
      }
    }
  }

  for (const toggle of toggles) {
    displayLayer(toggle.value, toggle.checked);
    toggle.addEventListener('change', () => displayLayer(toggle.value, toggle.checked));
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
      filterRecords();
    }
    selected = row;
    updateSidebar();
    map.invalidateSize({pan: false, animate: false});
    if (markers.has(row.id) || shapes.has(row.id)) {
      const toggle = toggles.find(item => item.value === row.kind);
      if (toggle) {
        toggle.checked = true;
        displayLayer(row.kind, true);
      }
      if (markers.has(row.id)) {
        const marker = markers.get(row.id);
        map.setView(marker.getLatLng(), row.coordinateType === 'reported-area' ? 11 : row.kind === 'mine' ? 13 : 14, {animate: !reduced.matches});
        clusters[row.kind].zoomToShowLayer(marker, () => marker.openTooltip());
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
    row.kind === 'river' && riverKey(row.name) === river.value);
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
      const active = records.filter(row => row.kind === kind && markers.has(row.id) && matchesFilters(row));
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
    const found = (terms.length ? [...searchRecords, ...featureRows] : searchRecords.filter(row => enabled.has(row.kind))).filter(row => {
      if (!matchesFilters(row)) return false;
      const index = normalize([row.name, row.nameAsReported, row.id, row.river, row.province, row.properties?.subtype,
        row.properties?.watershed, row.properties?.township, row.properties?.district, row.properties?.city,
        row.properties?.village, row.properties?.commune, row.properties?.local_admin_name,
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
      const tag = t(row.kind === 'fish' ? row.evidence : kinds[row.kind] || geographical[row.kind]);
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
    workspace.dispatchEvent(new Event('atlas-scope'));
  }
  country.addEventListener('change', () => {refreshRivers(); scopeChanged();});
  river.addEventListener('change', scopeChanged);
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
    workspace.dispatchEvent(new Event('atlas-scope'));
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
  );
  if (mapState.get('feature') && lookup.has(mapState.get('feature'))) choose(lookup.get(mapState.get('feature')), query);
  render();
  syncFull();

  launchDashboard({
    release, records, atlasVersion: extended.atlas_version, extensionVersion: water.version, riverKey,
    scope: () => ({country: country.value, river: river.value, selected, routes: routes[selected?.id] || []}),
    onScope: listener => workspace.addEventListener('atlas-scope', listener),
    clear: () => {
      country.value = query.value = '';
      refreshRivers();
      river.value = '';
      closeDetails(false);
      filterRecords();
      reset();
    },
  }).catch(console.error);
}

start().catch(error => {
  console.error(error);
  sidebar.hidden = false;
  workspace.classList.add('has-sidebar');
  byId('map-report').textContent = t('The map could not load. The geographic data are available below.');
  launchDashboard().catch(console.error);
});
