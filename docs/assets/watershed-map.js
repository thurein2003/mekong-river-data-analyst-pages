import {byId, element, fetchFile, link} from './common.js';
import {locale, t} from './language.js';

const palette = [
  [0, [30, 87, 104]], [300, [44, 121, 105]], [800, [95, 145, 108]],
  [1700, [172, 169, 116]], [3000, [176, 139, 98]], [4800, [154, 106, 91]], [6500, [250, 245, 236]],
];
const colors = `linear-gradient(to right, ${palette.map(([value, rgb]) =>
  `rgb(${rgb.join(',')}) ${value / 65}%`).join(',')})`;
const demName = 'Copernicus DEM GLO-90';
const subbasinSource = 'https://doi.org/10.1038/s41597-019-0300-6';
const riverSource = 'https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-rivers-lake-centerlines/';

function statusText(status, key) {
  status.dataset.i18n = key;
  status.textContent = t(key);
  status.hidden = false;
}

function colorTable() {
  const table = new Uint8ClampedArray(6501 * 3);
  for (let index = 1; index < palette.length; index += 1) {
    const [start, dark] = palette[index - 1], [end, light] = palette[index];
    for (let value = start; value <= end; value += 1) {
      const fraction = (value - start) / (end - start);
      for (let channel = 0; channel < 3; channel += 1) {
        table[value * 3 + channel] = dark[channel] + (light[channel] - dark[channel]) * fraction;
      }
    }
  }
  return table;
}

async function readElevation() {
  const [data, response] = await Promise.all([
    fetchFile('data/mekong-dem.json').then(file => file.json()), fetchFile('data/mekong-dem-values.png'),
  ]);
  const bitmap = await createImageBitmap(await response.blob(), {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
  const {width, height, bounds: [west, south, east, north], cell_size: cell, nodata} = data;
  if (width !== bitmap.width || height !== bitmap.height) {
    bitmap.close();
    throw new Error('Elevation raster size differs from its metadata');
  }
  const canvas = element('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const pixels = context.getImageData(0, 0, width, height);
  const heights = new Int16Array(width * height);
  const shade = colorTable();
  for (let index = 0; index < heights.length; index += 1) {
    const pixel = index * 4, rgba = pixels.data;
    if (!rgba[pixel + 3]) {
      heights[index] = nodata;
      continue;
    }
    const elevation = (rgba[pixel] << 8) + rgba[pixel + 1] + nodata;
    heights[index] = elevation;
    const base = 3 * Math.max(0, Math.min(6500, elevation));
    rgba[pixel] = shade[base];
    rgba[pixel + 1] = shade[base + 1];
    rgba[pixel + 2] = shade[base + 2];
  }
  context.putImageData(pixels, 0, 0);
  const blob = await new Promise(resolve => canvas.toBlob(resolve));
  if (!blob) throw new Error('Elevation image could not be generated');
  const crs = L.CRS.EPSG3857;
  const corners = [crs.unproject(L.point(west, south)), crs.unproject(L.point(east, north))];
  const overlay = L.imageOverlay(URL.createObjectURL(blob), corners, {
    pane: 'watershed-dem', interactive: false, className: 'watershed-dem-image',
    attribution: '<a href="#watershed-sources">Copernicus GLO-90</a>',
  });
  return {
    overlay, data,
    sample(latLng) {
      const {x, y} = crs.project(latLng);
      const column = Math.floor((x - west) / cell), row = Math.floor((north - y) / cell);
      if (column < 0 || column >= width || row < 0 || row >= height) return null;
      const value = heights[row * width + column];
      return value === nodata ? null : value;
    },
  };
}

function contains({lat, lng}, {type, coordinates}) {
  const polygons = type === 'Polygon' ? [coordinates] : coordinates;
  return polygons.some(polygon => {
    let inside = false;
    for (const ring of polygon) {
      for (let i = 1; i < ring.length; i += 1) {
        const [x1, y1] = ring[i - 1], [x2, y2] = ring[i];
        if ((y1 > lat) !== (y2 > lat) && lng < x1 + (x2 - x1) * (lat - y1) / (y2 - y1)) inside = !inside;
      }
    }
    return inside;
  });
}

export async function startWatershedMap() {
  const [basins, geography] = await Promise.all([
    fetchFile('data/mekong-watersheds.geojson').then(response => response.json()),
    fetchFile('data/map-boundaries.json').then(response => response.json()),
  ]);
  const mainstem = geography.features.filter(feature => feature.properties.river_type === 'mainstem');
  const node = byId('watershed-map'), status = byId('watershed-status');
  const demToggle = byId('watershed-show-dem'), basinToggle = byId('watershed-show-subbasins');
  const zoom = byId('watershed-zoom'), downstream = byId('watershed-downstream');
  const outline = L.geoJSON(basins.outline, {interactive: false, pane: 'watershed-outline',
    style: {color: '#163e56', weight: 2, fill: false}});
  const bounds = outline.getBounds();
  const map = L.map(node, {zoomSnap: .25, minZoom: 2, maxZoom: 13, maxBounds: bounds.pad(.35),
    scrollWheelZoom: false, preferCanvas: true});
  for (const [name, zIndex] of [['watershed-dem', 240], ['watershed-outline', 420], ['watershed-river', 430]]) {
    const pane = map.createPane(name);
    pane.style.zIndex = zIndex;
    pane.style.pointerEvents = 'none';
  }
  L.imageOverlay('assets/mekong-relief.webp', [[-5, 67], [46, 134]], {
    pane: 'tilePane', interactive: false, zIndex: 0, opacity: .46,
    attribution: '<a href="https://www.naturalearthdata.com/downloads/50m-raster-data/50m-shaded-relief/">Natural Earth relief</a>',
  }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    noWrap: true, bounds: bounds.pad(.35), zIndex: 1,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  }).addTo(map);
  outline.addTo(map);
  L.geoJSON(mainstem, {pane: 'watershed-river', interactive: false, style: {weight: 3.5, color: '#f7fafc'}}).addTo(map);
  L.geoJSON(mainstem, {pane: 'watershed-river', interactive: false, style: {weight: 1.8, color: '#075c83'}}).addTo(map);

  const areas = new Map();
  const subbasinStyle = {color: '#384b56', weight: .8, opacity: .78, fillOpacity: .02, fillColor: 'white'};
  const areasLayer = L.geoJSON(basins, {
    style: subbasinStyle,
    bubblingMouseEvents: false,
    onEachFeature: (feature, layer) => {
      areas.set(feature.id, layer);
      layer.on('click', event => inspect(event.latlng, layer));
    },
  }).addTo(map);
  map.attributionControl.addAttribution(`<a href="${subbasinSource}">BasinATLAS</a> · <a href="${riverSource}">Natural Earth river line</a>`);
  L.control.scale({imperial: false}).addTo(map);

  const marker = L.circleMarker([0, 0], {radius: 6, color: '#fff', weight: 2, fillColor: '#B91C1C', fillOpacity: 1,
    pane: 'watershed-river', interactive: false});
  let selected, point, elevation, elevationFailed = false, ready = false;
  function findArea(latLng) {
    return [...areas.values()].find(area => area.getBounds().contains(latLng) && contains(latLng, area.feature.geometry));
  }
  function renderInspection() {
    if (!point) return;
    const formatter = new Intl.NumberFormat(locale(), {maximumFractionDigits: 1});
    const coords = new Intl.NumberFormat(locale(), {maximumFractionDigits: 4, useGrouping: false});
    const record = selected?.feature.properties;
    const label = byId('watershed-inspection-title');
    label.textContent = record ? `${t('atlas-watershed-subbasin')} ${record.HYBAS_ID}` : t('atlas-watershed-outside');
    const fields = byId('watershed-fields');
    function row(key, value) {
      fields.append(element('dt', t(key)), element('dd', value));
    }
    fields.replaceChildren();
    row('atlas-watershed-coordinate', `${coords.format(point.lat)}, ${coords.format(point.lng)}`);
    const height = selected ? elevation?.sample(point) : null;
    row('atlas-watershed-legend', Number.isFinite(height) ? `${formatter.format(height)} m` : t('atlas-watershed-no-height'));
    if (record) {
      row('atlas-watershed-area', `${formatter.format(record.SUB_AREA)} km²`);
      row('atlas-watershed-upstream', `${formatter.format(record.UP_AREA)} km²`);
      if (record.ENDO) row('atlas-watershed-drainage', t('atlas-watershed-endorheic'));
      const source = element('dd');
      source.append(link(record.source_url, 'BasinATLAS'));
      if (Number.isFinite(height)) source.append(' · ', link(elevation.data.source_url, demName));
      fields.append(element('dt', t('atlas-watershed-source')), source);
    }
    zoom.hidden = !selected;
    downstream.hidden = !areas.has(record?.NEXT_DOWN);
    byId('watershed-inspection').hidden = false;
  }

  function inspect(latLng, area = findArea(latLng)) {
    if (selected) areasLayer.resetStyle(selected);
    point = latLng;
    selected = area;
    marker.setLatLng(latLng).addTo(map);
    if (area) area.setStyle({color: '#991B1B', weight: 2.8, opacity: 1, fillColor: '#fff', fillOpacity: .07}).bringToFront();
    renderInspection();
  }
  const fitBasin = () => map.fitBounds(bounds, {padding: [24, 24], animate: false});
  function resize() {
    if (!node.clientWidth || !node.clientHeight) return;
    map.invalidateSize({animate: false});
    if (!ready) fitBasin();
    ready = true;
  }
  function syncElevation() {
    if (elevation && demToggle.checked) elevation.overlay.addTo(map);
    else elevation?.overlay.remove();
    byId('watershed-legend').hidden = !(elevation && demToggle.checked);
    if (elevationFailed) statusText(status, 'atlas-watershed-dem-error');
  }

  map.on('click', event => inspect(event.latlng));
  byId('watershed-center').addEventListener('click', () => inspect(map.getCenter()));
  byId('watershed-fit').addEventListener('click', fitBasin);
  zoom.addEventListener('click', () => map.fitBounds(selected.getBounds(), {padding: [22, 22], animate: false}));
  downstream.addEventListener('click', () => {
    const next = areas.get(selected.feature.properties.NEXT_DOWN);
    const [lon, lat] = next.feature.properties.map_label_point;
    map.fitBounds(next.getBounds(), {padding: [22, 22], animate: false});
    inspect(L.latLng(lat, lon), next);
  });
  basinToggle.addEventListener('change', () => {
    if (basinToggle.checked) areasLayer.addTo(map);
    else areasLayer.remove();
  });
  demToggle.addEventListener('change', syncElevation);
  byId('watershed-view').addEventListener('click', event => {
    if (event.target.closest('a[href="#watershed-sources"]')) byId('watershed-sources').open = true;
  });
  document.addEventListener('mekong-language', renderInspection);
  new ResizeObserver(resize).observe(node);
  resize();

  byId('watershed-colors').style.background = colors;
  byId('watershed-ticks').append(...[0, 2000, 4000, 6500].map(value => {
    const tick = element('span', String(value));
    tick.style.left = value / 65 + '%';
    return tick;
  }));
  try {
    elevation = await readElevation();
    status.hidden = true;
    syncElevation();
    renderInspection();
  } catch (error) {
    console.error(error);
    elevationFailed = true;
    statusText(status, 'atlas-watershed-dem-error');
  }
}
