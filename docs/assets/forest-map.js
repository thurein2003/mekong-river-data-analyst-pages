import {byId, fetchFile} from './common.js';
import {locale, t} from './language.js';

const tiles = 'https://tiles.globalforestwatch.org/';
const coverage = 'https://developers.google.com/earth-engine/datasets/catalog/UMD_hansen_global_forest_change_2025_v1_13';
const years = {first: 2001, last: 2025};
const reachCenters = {
  upper: [28.2, 98.86494],
  triangle: [20.34555, 100.09987],
  'nong-khai': [17.90125, 102.75204],
  'phnom-penh': [11.56112, 104.95633],
  delta: [10.75, 105.35142],
};

function polygonRings(feature) {
  const {type, coordinates} = feature.geometry;
  const polygons = type === 'Polygon' ? [coordinates] : coordinates;
  return polygons.flatMap(polygon => polygon.map(ring => ring.map(([lon, lat]) => [lat, lon])));
}

function label(node, key) {
  node.dataset.i18n = key;
  node.textContent = t(key);
}

export async function startForestMap() {
  const [{features}, corridor] = await Promise.all([
    fetchFile('data/map-boundaries.json').then(response => response.json()),
    fetchFile('data/forest-corridor.geojson').then(response => response.json()),
  ]);
  const basin = features.find(feature => feature.properties.layer === 'basin');
  const rivers = features.filter(feature => feature.properties.river_type === 'mainstem');
  if (!basin || !rivers.length) throw new Error('Mekong basin or main channel is unavailable');

  const node = byId('gnw-map'), status = byId('gnw-status');
  const scope = byId('gnw-scope'), selector = byId('gnw-layer'), reach = byId('gnw-reach');
  const from = byId('gnw-start'), through = byId('gnw-end'), opacity = byId('gnw-opacity');
  const boundaryStyle = {pane: 'forest-boundary', interactive: false};
  const basinOutline = L.geoJSON(basin, {...boundaryStyle, style: {color: '#455468', weight: 1.35, dashArray: '4 4', fill: false}});
  const corridorOutline = L.geoJSON(corridor, {...boundaryStyle, style: {color: '#546e7a', weight: 1.3, fill: false}});
  const bounds = {basin: basinOutline.getBounds(), corridor: corridorOutline.getBounds()};
  const masks = {basin: polygonRings(basin), corridor: polygonRings(corridor)};
  const outer = bounds.corridor.pad(.1);
  const map = L.map(node, {
    minZoom: 2, maxZoom: 14, zoomSnap: .25, preferCanvas: true, scrollWheelZoom: false,
    maxBounds: outer, maxBoundsViscosity: 1,
  });

  L.imageOverlay('assets/mekong-relief.webp', [[-5, 67], [46, 134]], {
    pane: 'tilePane', interactive: false, zIndex: 0,
    attribution: '<a href="https://www.naturalearthdata.com/downloads/50m-raster-data/50m-shaded-relief/">Natural Earth relief</a>',
  }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    bounds: outer, noWrap: true, zIndex: 1,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  }).addTo(map);

  for (const [name, zIndex] of [['forest-mask', 410], ['forest-boundary', 420], ['forest-river', 430]]) {
    const pane = map.createPane(name);
    pane.style.zIndex = zIndex;
    pane.style.pointerEvents = 'none';
  }
  const extent = outer.pad(2);
  const shell = [extent.getSouthWest(), extent.getNorthWest(), extent.getNorthEast(), extent.getSouthEast()];
  const mask = L.polygon([shell, ...masks[scope.value]], {
    pane: 'forest-mask', interactive: false, stroke: false, fill: true, fillColor: '#F4F7FA', fillOpacity: 1, fillRule: 'evenodd',
  }).addTo(map);
  basinOutline.addTo(map);
  const riverStyle = {pane: 'forest-river', interactive: false};
  L.geoJSON(rivers, {...riverStyle, style: {color: 'white', weight: 5.5}}).addTo(map);
  L.geoJSON(rivers, {...riverStyle, style: {color: '#075c83', weight: 3}}).addTo(map);

  const riverNames = [
    ['atlas-forest-lancang-name', reachCenters.upper],
    ['atlas-forest-mekong-name', reachCenters['nong-khai']],
  ].map(([key, center]) => {
    const tooltip = L.tooltip({className: 'gnw-river-label', direction: 'right', offset: [4, 0], opacity: 1});
    tooltip.setLatLng(center).setContent(t(key)).addTo(map);
    return [tooltip, key];
  });
  map.attributionControl.addAttribution('<a href="https://datacatalog.worldbank.org/infrastructure-data/search/dataset/0041426/major-river-basins-of-the-world">World Bank basin</a>');
  map.attributionControl.addAttribution('<a href="https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-rivers-lake-centerlines/">Natural Earth river line</a>');
  L.control.scale().addTo(map);

  for (let year = years.first; year <= years.last; year += 1) {
    from.add(new Option(String(year), String(year)));
    through.add(new Option(String(year), String(year)));
  }
  from.value = String(years.first);
  through.value = String(years.last);

  let initialized = false;
  function fit(reset = false) {
    if (!node.clientWidth || !node.clientHeight) return;
    const target = bounds[scope.value], padding = L.point(20, 20);
    map.invalidateSize({animate: false, pan: false});
    map.setMinZoom(2);
    if (reset || !initialized) {
      map.setMaxBounds(target.pad(.1));
      map.fitBounds(target, {padding, animate: false});
    }
    map.setMinZoom(map.getBoundsZoom(target, false, padding.multiplyBy(2)));
    initialized = true;
  }

  const forest = L.tileLayer('', {
    bounds: bounds.corridor, noWrap: true, maxNativeZoom: 13, zIndex: 2,
    opacity: Number(opacity.value) / 100,
    attribution: `<a href="https://globalnaturewatch.org/">Global Nature Watch (WRI)</a> · <a href="${coverage}">Hansen et al. / UMD, Google, USGS, NASA</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>`,
  });
  forest.on('loading', () => { status.hidden = true; });
  forest.on('tileerror', () => {
    label(status, 'atlas-forest-tile-error');
    status.hidden = false;
  });

  function setLayer() {
    const loss = selector.value === 'loss';
    const url = loss
      ? `umd_tree_cover_loss/v1.13/dynamic/{z}/{x}/{y}.png?render_type=true_color&start_year=${from.value}&end_year=${through.value}&tree_cover_density_threshold=30`
      : 'umd_tree_cover_density_2000/v1.8/tcd_30/{z}/{x}/{y}.png';
    status.hidden = true;
    // Reattach to recalculate the integer tile zoom after a fractional map fit.
    forest.remove().setUrl(tiles + url).addTo(map);
    byId('gnw-years').hidden = !loss;
    byId('gnw-tile-key').className = loss ? 'gnw-key gnw-key-loss' : 'gnw-key gnw-key-canopy';
    label(byId('gnw-tile-label'), loss ? 'atlas-forest-loss' : 'atlas-forest-canopy');
    label(byId('gnw-method'), loss ? 'atlas-forest-loss-method' : 'atlas-forest-canopy-method');
  }

  function setScope() {
    const showCorridor = scope.value === 'corridor';
    if (showCorridor) corridorOutline.addTo(map);
    else corridorOutline.remove();
    mask.setLatLngs([shell, ...masks[scope.value]]);
    byId('gnw-corridor-key').hidden = !showCorridor;
    label(byId('gnw-extent-note'), showCorridor ? 'atlas-forest-corridor-method' : 'atlas-forest-basin-method');
    fit(true);
  }

  function setOpacity() {
    const value = new Intl.NumberFormat(locale(), {style: 'percent'}).format(Number(opacity.value) / 100);
    forest.setOpacity(Number(opacity.value) / 100);
    opacity.setAttribute('aria-valuetext', value);
    byId('gnw-opacity-value').value = value;
  }

  from.addEventListener('change', () => {
    if (Number(from.value) > Number(through.value)) through.value = from.value;
    setLayer();
  });
  through.addEventListener('change', () => {
    if (Number(through.value) < Number(from.value)) from.value = through.value;
    setLayer();
  });
  reach.addEventListener('change', () => {
    const center = reachCenters[reach.value];
    if (!center) return;
    map.setView(center, 9, {animate: false});
    reach.value = '';
  });
  scope.addEventListener('change', setScope);
  selector.addEventListener('change', setLayer);
  opacity.addEventListener('input', setOpacity);
  document.addEventListener('mekong-language', () => {
    for (const [tooltip, key] of riverNames) tooltip.setContent(t(key));
    setOpacity();
  });
  byId('gnw-reset').addEventListener('click', () => fit(true));
  new ResizeObserver(() => fit()).observe(node);

  setScope();
  setLayer();
  setOpacity();
}
