import {byId, fetchFile} from './common.js';
import {t} from './language.js';

const tiles = 'https://tiles.globalforestwatch.org/';
const coverage = 'https://developers.google.com/earth-engine/datasets/catalog/UMD_hansen_global_forest_change_2025_v1_13';
const layers = {
  loss: {
    url: 'umd_tree_cover_loss/v1.13/dynamic/{z}/{x}/{y}.png?render_type=true_color&start_year=2001&end_year=2025&tree_cover_density_threshold=30',
    note: 'atlas-forest-loss-method',
  },
  canopy: {url: 'umd_tree_cover_density_2000/v1.8/tcd_30/{z}/{x}/{y}.png', note: 'atlas-forest-canopy-method'},
};

export async function startForestMap() {
  const {features} = await (await fetchFile('data/map-boundaries.json')).json();
  const basin = features.find(feature => feature.properties.layer === 'basin');
  if (!basin) throw new Error('Mekong basin boundary is unavailable');

  const node = byId('gnw-map'), status = byId('gnw-status'), selector = byId('gnw-layer');
  const outline = L.geoJSON(basin, {interactive: false, pane: 'forest-boundary', style: {
    color: '#24677f', weight: 1.7, fill: false,
  }});
  const bounds = outline.getBounds();
  const region = bounds.pad(.08);
  const map = L.map(node, {
    minZoom: 2, maxZoom: 14, zoomSnap: .25, preferCanvas: true, scrollWheelZoom: false,
    maxBounds: region, maxBoundsViscosity: 1,
  });

  L.imageOverlay('assets/mekong-relief.webp', [[-5, 67], [46, 134]], {
    pane: 'tilePane', interactive: false, zIndex: 0,
    attribution: '<a href="https://www.naturalearthdata.com/downloads/50m-raster-data/50m-shaded-relief/">Natural Earth</a>',
  }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    bounds: region, noWrap: true, zIndex: 1,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  }).addTo(map);

  // Keep the basin's interior visible by subtracting its rings from the map mask.
  const extent = region.pad(2);
  const shell = [extent.getSouthWest(), extent.getNorthWest(), extent.getNorthEast(), extent.getSouthEast()];
  const polygons = basin.geometry.type === 'Polygon' ? [basin.geometry.coordinates] : basin.geometry.coordinates;
  const rings = polygons.flatMap(polygon => polygon.map(ring => ring.map(([lon, lat]) => [lat, lon])));
  for (const [name, zIndex] of [['forest-mask', 410], ['forest-boundary', 420]]) {
    const pane = map.createPane(name);
    pane.style.zIndex = zIndex;
    pane.style.pointerEvents = 'none';
  }
  L.polygon([shell, ...rings], {
    pane: 'forest-mask', interactive: false, stroke: false, fill: true, fillColor: '#F4F7FA', fillOpacity: 1, fillRule: 'evenodd',
  }).addTo(map);
  outline.addTo(map);
  map.attributionControl.addAttribution('<a href="https://datacatalog.worldbank.org/infrastructure-data/search/dataset/0041426/major-river-basins-of-the-world">World Bank basin boundary</a>');
  L.control.scale({imperial: false}).addTo(map);

  function fit() {
    if (!node.clientWidth || !node.clientHeight) return;
    map.invalidateSize({animate: false, pan: false});
    map.setMinZoom(2);
    map.setMinZoom(map.getBoundsZoom(bounds, false, L.point(28, 28)));
    if (!initialized) map.fitBounds(bounds, {padding: [14, 14], animate: false});
    initialized = true;
  }

  let initialized = false;
  let active;
  function chooseLayer() {
    const {url, note} = layers[selector.value];
    if (active) active.remove();
    const next = L.tileLayer(tiles + url, {
      bounds, noWrap: true, maxNativeZoom: 13, zIndex: 2,
      attribution: `<a href="https://globalnaturewatch.org/">Global Nature Watch (WRI)</a> · <a href="${coverage}">Hansen et al. / UMD, Google, USGS, NASA</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>`,
    });
    next.on('loading', () => {
      if (active === next) status.hidden = true;
    });
    next.on('tileerror', () => {
      if (active !== next) return;
      status.hidden = false;
      status.dataset.i18n = 'atlas-forest-tile-error';
      status.textContent = t('atlas-forest-tile-error');
    });
    active = next;
    next.addTo(map);
    const method = byId('gnw-method');
    method.dataset.i18n = note;
    method.textContent = t(note);
    status.hidden = true;
  }

  new ResizeObserver(fit).observe(node);
  byId('gnw-reset').addEventListener('click', () => map.fitBounds(bounds, {padding: [14, 14], animate: false}));
  selector.addEventListener('change', chooseLayer);
  chooseLayer();
  fit();
}
