import {loadSpecies} from './species-data.js';
import {addSpeciesEvidence, readRegions} from './species-map.js';
import {byId, countries, count, element, fetchFile, label, link, releaseInfo} from './common.js';
import {t} from './language.js';

const kinds = {station: 'Monitoring stations', fish: 'Documented fish observations', specimen: 'Specimen locations'};
const geographical = {country: 'Countries', province: 'Provinces and states', basin: 'Mekong basin boundary', river: 'Mekong and tributaries', direction: 'Upstream and downstream'};
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const focusRank = {TH: 0, MM: 1, CN: 2, LA: 3, KH: 4, VN: 5};
const normalize = value => value.normalize('NFKC').toLocaleLowerCase();
const positioned = row => Number.isFinite(row.lat) && Number.isFinite(row.lon);
const displayCountry = code => t(countries[code] || code || '');
const mapDate = row => row.date || [row.startDate, row.endDate].filter(Boolean).join(' – ');
const workspace = byId('map-workspace');
const details = byId('map-detail');
const featureRows = [];
let lastTarget;

function field(list, title, value) {
  if (!value) return;
  const entry = element('dd');
  entry.append(value);
  list.append(element('dt', t(title)), entry);
}

function showDetails(row) {
  details.hidden = false;
  byId('map-detail-title').textContent = row.name;
  const list = element('dl');
  field(list, 'Country', displayCountry(row.country));
  field(list, 'River or catchment', row.river);
  if (row.kind in kinds) {
    field(list, 'Sampling or observation date', mapDate(row) || t('Date unavailable'));
    field(list, 'Evidence status', t(row.evidence));
    field(list, row.kind === 'station' ? 'Example station record' : 'Reported result', row.summary);
    if (row.recordCount > 1) field(list, 'Records', count(row.recordCount));
  }
  field(list, 'Location precision', row.coordinateScope || row.context || t('Coordinates unavailable'));
  const source = element('div');
  source.append(link(row.sourceUrl, t('Original source')));
  if (row.sourceLocator) source.append(element('span', row.sourceLocator, 'subline'));
  field(list, 'Original source', source);
  if (row.locationSourceUrl && row.locationSourceUrl !== row.sourceUrl) {
    field(list, 'Location reference', link(row.locationSourceUrl, t('Location reference')));
  }
  byId('map-detail-content').replaceChildren(list);
}

function icon(kind) {
  return L.divIcon({className: 'record-map-icon', html: `<span class="map-dot ${kind}" aria-hidden="true"></span>`, iconSize: [18, 18], iconAnchor: [9, 9]});
}

function geometryStyle({properties: feature}) {
  if (feature.layer === 'river') {
    return {color: feature.river_type === 'mainstem' ? '#04759d' : '#3a8eac', weight: feature.river_type === 'mainstem' ? 3 : 1.35, opacity: .88, interactive: true};
  }
  if (feature.layer === 'basin') return {color: '#267f95', weight: 1.7, dashArray: '7 5', fillColor: '#55a5bf', fillOpacity: .085};
  if (feature.layer === 'country') return {color: '#667487', weight: 1.5, opacity: .72, fill: false};
  return {color: '#94a3b8', weight: .8, opacity: .65, dashArray: '3 3', fill: false};
}

async function start() {
  const [release, {records, version}, geometry] = await Promise.all([
    releaseInfo(),
    fetchFile('data/map-records.json').then(response => response.json()),
    fetchFile('data/map-boundaries.json').then(response => response.json()),
  ]);
  if (version !== release.version) throw new Error('Map index version mismatch');
  const map = L.map('basin-map', {scrollWheelZoom: false, minZoom: 3, maxZoom: 18, zoomSnap: .25, zoomAnimation: !reduced.matches});
  const basinBounds = L.latLngBounds([[9.1, 94.5], [33.8, 110.6]]);
  const reset = () => map.fitBounds(basinBounds, {padding: [16, 18], animate: !reduced.matches});
  reset();
  L.control.scale({position: 'bottomright', imperial: false}).addTo(map);
  const standard = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxNativeZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  }).addTo(map);
  const terrain = L.imageOverlay('assets/mekong-relief.webp', [[-5, 67], [46, 134]], {
    alt: 'Natural Earth generalized shaded relief of Southeast Asia',
    attribution: '<a href="https://www.naturalearthdata.com/downloads/50m-raster-data/50m-shaded-relief/">Natural Earth shaded relief</a>',
    pane: 'tilePane',
  });
  const tileStatus = byId('tile-status');
  standard.on('tileerror', () => {
    tileStatus.hidden = false;
    tileStatus.textContent = t('Some street tiles could not load. Geographic layers remain available.');
  });
  standard.on('load', () => {
    if (map.getPane('tilePane').querySelectorAll('.leaflet-tile-loaded').length > 1) tileStatus.hidden = true;
  });

  const clusters = Object.fromEntries(Object.keys(kinds).map(kind => [kind, L.markerClusterGroup({
    showCoverageOnHover: false, maxClusterRadius: 42, animate: !reduced.matches,
    iconCreateFunction: cluster => L.divIcon({className: `map-cluster ${kind}`, html: String(cluster.getChildCount()), iconSize: [34, 34]}),
  })]));
  const geoLayers = Object.fromEntries(Object.keys(geographical).map(key => [key, L.featureGroup()]));
  const markers = new Map();
  const shapes = new Map();
  let selected = null;

  function show(row) {
    selected = row;
    showDetails(row);
    if (workspace.clientWidth < 760) {
      details.scrollIntoView({block: 'nearest', behavior: reduced.matches ? 'instant' : 'smooth'});
    }
  }

  for (const row of records) {
    if (!positioned(row)) continue;
    const marker = L.marker([row.lat, row.lon], {title: row.name, alt: row.name, icon: icon(row.kind)});
    marker.bindTooltip(element('span', row.name));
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
    const shape = L.geoJSON(feature, {
      style: geometryStyle,
      pointToLayer: (point, coords) => L.marker(coords, {icon: icon('direction'), title: point.properties.name}),
    });
    if (p.layer === 'direction' || p.layer === 'river') shape.bindTooltip(element('span', p.name));
    shape.on('click', () => show(row));
    shapes.set(row.id, shape);
    geoLayers[p.layer].addLayer(shape);
  }
  const layers = {...clusters, ...geoLayers, species: L.featureGroup()};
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
    if (on) layers[layer].addTo(map);
    else map.removeLayer(layers[layer]);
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
  for (const toggle of toggles) {
    displayLayer(toggle.value, toggle.checked);
    toggle.addEventListener('change', () => displayLayer(toggle.value, toggle.checked));
  }
  for (const radio of document.querySelectorAll('[name=basemap]')) {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      const landscape = radio.value === 'terrain';
      map.removeLayer(landscape ? standard : terrain);
      (landscape ? terrain : standard).addTo(map);
      tileStatus.hidden = true;
    });
  }

  function choose(row, button) {
    lastTarget = button;
    for (const marker of markers.values()) marker.closeTooltip();
    if (markers.has(row.id) || shapes.has(row.id)) {
      const toggle = toggles.find(item => item.value === row.kind);
      toggle.checked = true;
      displayLayer(row.kind, true);
      if (markers.has(row.id)) {
        const marker = markers.get(row.id);
        map.setView(marker.getLatLng(), row.coordinateType === 'reported-area' ? 12 : 14, {animate: !reduced.matches});
        clusters[row.kind].zoomToShowLayer(marker, () => marker.openTooltip());
      } else {
        const bounds = shapes.get(row.id).getBounds();
        if (bounds.isValid()) map.fitBounds(bounds, {maxZoom: 11, padding: [24, 24], animate: !reduced.matches});
      }
    }
    show(row);
    byId('map-detail-title').focus({preventScroll: true});
  }

  const query = byId('location-query');
  if (mapState.has('location')) query.value = mapState.get('location');
  const results = byId('map-results');
  const searchRecords = [...records].sort((a, b) => (focusRank[a.country] ?? 99) - (focusRank[b.country] ?? 99) || a.name.localeCompare(b.name));
  function render() {
    const terms = normalize(query.value.trim()).split(/\s+/).filter(Boolean);
    const found = (terms.length ? [...searchRecords, ...featureRows] : searchRecords).filter(row => {
      const index = normalize([row.name, row.nameAsReported, row.id, row.river, row.province, countries[row.country], displayCountry(row.country), ...row.aliases || []].filter(Boolean).join(' '));
      return terms.every(term => index.includes(term));
    });
    byId('map-report').textContent = terms.length
      ? `${count(found.length)} ${t('Matching locations')}${found.length > 24 ? ` · ${t('First 24 shown')}` : ''}`
      : `${count(records.filter(positioned).length)} ${t('with map positions')} · ${count(records.filter(row => !positioned(row)).length)} ${t('without coordinates')}`;
    results.replaceChildren();
    for (const row of (terms.length ? found.slice(0, 24) : found)) {
      const button = element('button', row.name, 'map-result');
      button.type = 'button';
      const tag = t(row.kind === 'fish' ? row.evidence : kinds[row.kind] || geographical[row.kind]);
      const note = [tag, displayCountry(row.country), row.kind in kinds && !positioned(row) ? t('Coordinates unavailable') : ''].filter(Boolean).join(' · ');
      button.append(element('span', note, 'subline'));
      button.addEventListener('click', () => choose(row, button));
      results.append(button);
    }
    if (!found.length) results.append(element('p', t('No matching places or source records.'), 'subline'));
  }
  query.addEventListener('input', render);
  byId('location-search').addEventListener('submit', event => {event.preventDefault(); results.querySelector('button')?.focus();});
  byId('map-reset').addEventListener('click', reset);
  byId('map-detail-close').addEventListener('click', () => {
    markers.get(selected?.id)?.closeTooltip();
    details.hidden = true;
    selected = null;
    lastTarget?.focus();
  });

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
    }
  });
  document.addEventListener('mekong-language', () => { render(); if (selected) showDetails(selected); syncFull(); if (speciesToggle.checked) updateSpecies(false); });
  new ResizeObserver(() => map.invalidateSize({pan: false})).observe(byId('basin-map'));

  const credits = byId('map-credits');
  credits.append(
    link('https://www.naturalearthdata.com/about/terms-of-use/', 'Made with Natural Earth'),
    ' · ', link(geometry.sources.basin.source_url, 'World Bank Major River Basins (CC BY 4.0)'),
    ' · ', link(geometry.sources['gms-rivers'].source_url, 'ADB / EOC and FAO via Open Development Mekong (CC BY 4.0)'),
    ' · ', link('https://www.geonames.org/about.html', 'GeoNames (CC BY 4.0)'),
  );
  render();
  syncFull();
}

start().catch(error => {
  console.error(error);
  byId('map-report').textContent = t('The map could not load. The geographic data are available below.');
});
