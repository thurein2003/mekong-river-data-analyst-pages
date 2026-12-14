import {byId} from './common.js';
import {t} from './language.js';

const vendor = new URL('./vendor/maplibre-5.24.0/', import.meta.url);
const styleURL = 'https://tiles.openfreemap.org/styles/liberty';
const satellite = 'settlement-satellite';
const elevation = 'settlement-elevation';
const buildingSource = 'settlement-buildings';
const buildingArchive = 'https://tiles.overturemaps.org/2026-11-18.0/buildings.pmtiles';
// Camera centers near the waterfronts. See the GeoNames and Sop Ruak links in the README.
const places = {
  'nong-khai': [102.740, 17.882],
  'sop-ruak': [100.084, 20.346],
  vientiane: [102.607, 17.961],
  jinghong: [100.799, 22.015],
};
const credits = {
  satellite: '<a href="https://cloudless.eox.at/">EOxCloudless</a> by <a href="https://eox.at/">EOX IT Services GmbH</a> (Contains modified Copernicus Sentinel data 2016)',
  elevation: '<a href="https://mapterhorn.com/attribution/">Mapterhorn elevation and sources</a>',
  buildings: '<a href="https://docs.overturemaps.org/attribution/#buildings">Overture Maps Foundation</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
};

let library;
function loadLibrary() {
  if (library) return library;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('maplibre-gl.css', vendor);
  const script = document.createElement('script');
  script.src = new URL('maplibre-gl.js', vendor);
  const pmtiles = document.createElement('script');
  pmtiles.src = new URL('./vendor/pmtiles-4.5.0/pmtiles.js', import.meta.url);
  const resources = [css, script, pmtiles];
  library = Promise.all(resources.map(node => new Promise((resolve, reject) => {
    node.onload = resolve;
    node.onerror = reject;
    document.head.append(node);
  }))).then(() => {
    const lib = globalThis.maplibregl;
    lib.addProtocol('pmtiles', new globalThis.pmtiles.Protocol().tile);
    return lib;
  }).catch(error => {
    for (const node of resources) node.remove();
    library = undefined;
    throw error;
  });
  return library;
}

function configureStyle(style, showSatellite, scale) {
  style.sources[satellite] = {
    type: 'raster', tileSize: 256, maxzoom: 14, attribution: credits.satellite,
    tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'],
  };
  style.sources[elevation] = {
    type: 'raster-dem', encoding: 'terrarium', tileSize: 512, maxzoom: 12,
    tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'], attribution: credits.elevation,
  };
  style.sources[buildingSource] = {
    type: 'vector', url: 'pmtiles://' + buildingArchive, attribution: credits.buildings,
  };
  style.terrain = {source: elevation, exaggeration: scale};
  style.light = {anchor: 'map', color: '#fff6e8', intensity: .36, position: [1.1, 290, 38]};

  style.layers = style.layers.filter(layer => !['building', 'poi'].includes(layer['source-layer']) && !layer.id.includes('shield'));
  const firstSymbol = style.layers.findIndex(layer => layer.type === 'symbol');
  style.layers.splice(firstSymbol < 0 ? style.layers.length : firstSymbol, 0, {
    id: satellite, type: 'raster', source: satellite,
    layout: {visibility: showSatellite ? 'visible' : 'none'},
  });
  const aboveGround = ['!=', ['get', 'is_underground'], true];
  const base = ['max', 0, ['number', ['get', 'min_height'], 0]];
  const labelIndex = style.layers.findIndex(layer => layer['source-layer'] === 'place');
  const buildings = ['building', 'building_part'].map(sourceLayer => ({
    id: sourceLayer === 'building' ? 'building-3d' : 'building-parts-3d',
    type: 'fill-extrusion', source: buildingSource, 'source-layer': sourceLayer, minzoom: 14,
    filter: sourceLayer === 'building' ? ['all', aboveGround, ['!=', ['get', 'has_parts'], true]] : aboveGround,
    paint: {
      'fill-extrusion-height': ['max', ['+', base, 1], ['number', ['get', 'height'],
        ['*', 3, ['max', 1, ['number', ['get', 'num_floors'], 1.5]]]]],
      'fill-extrusion-base': base,
      'fill-extrusion-color': '#e5dac7',
      'fill-extrusion-opacity': 1,
      'fill-extrusion-vertical-gradient': true,
    },
  }));
  style.layers.splice(labelIndex < 0 ? style.layers.length : labelIndex, 0, ...buildings);
  return style;
}

export async function showSettlements({point, bounds, signal}) {
  const node = byId('settlement-map'), place = byId('settlement-place');
  const basemap = byId('settlement-basemap'), camera = byId('settlement-camera'), scale = byId('settlement-scale');
  const status = byId('settlement-status');
  const controls = [place, basemap, camera, scale];
  const query = new URLSearchParams(location.search);
  const selectedPlace = query.get('place');
  place.querySelector('[value="selection"]').hidden = !point;
  place.value = point ? 'selection' : Object.hasOwn(places, selectedPlace) ? selectedPlace : 'nong-khai';
  const center = () => place.value === 'selection' ? point : places[place.value];
  const angle = () => camera.value === 'overhead' ? {pitch: 0, bearing: 0} : {pitch: 60, bearing: -16};
  const satelliteVisible = () => basemap.value === 'satellite';
  function showStatus(key) {
    status.dataset.i18n = key;
    status.textContent = t(key);
    status.hidden = false;
  }
  const [lib, baseStyle] = await Promise.all([
    loadLibrary(),
    fetch(styleURL, {signal: AbortSignal.any([signal, AbortSignal.timeout(20000)])}).then(response => {
      if (!response.ok) throw new Error('OpenFreeMap style request failed');
      return response.json();
    }),
  ]);
  if (signal.aborted) return;
  const style = configureStyle(baseStyle, satelliteVisible(), Number(scale.value));
  node.hidden = false;
  let map;
  try {
    map = new lib.Map({
      container: node, style, center: center(), zoom: 15.6, ...angle(), maxBounds: bounds,
      minZoom: 5, maxZoom: 19, maxPitch: 75, scrollZoom: false, fadeDuration: 0,
      attributionControl: false,
    });
  } catch (error) {
    node.replaceChildren();
    node.hidden = true;
    throw error;
  }
  map.addControl(new lib.NavigationControl({visualizePitch: true}), 'top-right');
  map.addControl(new lib.ScaleControl(), 'top-left');
  map.addControl(new lib.AttributionControl({compact: false}), 'bottom-right');
  const canvas = map.getCanvas();
  const localize = () => canvas.setAttribute('aria-label', t('atlas-settlements'));
  localize();
  document.addEventListener('mekong-language', localize, {signal});
  map.on('error', () => showStatus('atlas-settlement-tiles-error'));
  map.on('load', () => {
    if (status.dataset.i18n === 'atlas-settlement-loading') status.hidden = true;
  });
  map.on('style.load', () => {
    for (const control of controls) control.disabled = false;
  });
  function move(options) {
    map.easeTo({...options, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 550});
  }
  place.addEventListener('change', () => move({center: center(), zoom: 15.6, ...angle()}), {signal});
  basemap.addEventListener('change', () => {
    map.setLayoutProperty(satellite, 'visibility', satelliteVisible() ? 'visible' : 'none');
    if (status.dataset.i18n === 'atlas-settlement-tiles-error') status.hidden = true;
  }, {signal});
  camera.addEventListener('change', () => move(angle()), {signal});
  scale.addEventListener('change', () => map.setTerrain({source: elevation, exaggeration: Number(scale.value)}), {signal});

  return {
    dispose() {
      map.remove();
      node.hidden = true;
      for (const control of controls) control.disabled = true;
    },
  };
}
