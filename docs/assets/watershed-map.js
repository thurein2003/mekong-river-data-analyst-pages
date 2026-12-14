import {byId, downloadBlob, element, fetchFile, link} from './common.js';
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
    overlay, data, values: heights,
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

const nextBasin = record => record.ENDO === 2 ? 0 : record.NEXT_DOWN;

function basinLayer(dataset, inspect) {
  const areas = new Map(), feeders = new Map();
  const layer = L.geoJSON(dataset, {
    style: {color: '#384b56', weight: dataset.level === 8 ? .6 : .8, opacity: .78, fillOpacity: .02, fillColor: 'white'},
    bubblingMouseEvents: false,
    onEachFeature: (feature, polygon) => {
      areas.set(feature.id, polygon);
      polygon.on('click', event => inspect(event.latlng, polygon));
      const next = nextBasin(feature.properties);
      if (next) {
        if (!feeders.has(next)) feeders.set(next, []);
        feeders.get(next).push(feature.id);
      }
    },
  });
  return {layer, areas, feeders, level: dataset.level};
}

function upstreamOf(area, dataset) {
  if (!area) return [];
  const seen = new Set([area.feature.id]), queue = [area.feature.id];
  for (let index = 0; index < queue.length; index += 1) {
    for (const id of dataset.feeders.get(queue[index]) || []) {
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push(id);
    }
  }
  return queue.slice(1).map(id => dataset.areas.get(id));
}

export async function startWatershedMap() {
  const elevationPending = readElevation();
  // Handle a raster failure after the map is ready, even if it fails first.
  elevationPending.catch(() => {});
  const [basins, geography] = await Promise.all([
    fetchFile('data/mekong-watersheds.geojson').then(response => response.json()),
    fetchFile('data/map-boundaries.json').then(response => response.json()),
  ]);
  const mainstem = geography.features.filter(feature => feature.properties.river_type === 'mainstem');
  const tributaries = geography.features.filter(feature => feature.properties.river_type === 'tributary');
  const node = byId('watershed-map'), status = byId('watershed-status');
  const demToggle = byId('watershed-show-dem'), basinToggle = byId('watershed-show-subbasins');
  const zoom = byId('watershed-zoom'), downstream = byId('watershed-downstream');
  const level = byId('watershed-level'), levelStatus = byId('watershed-level-status');
  const upstream = byId('watershed-upstream'), traceNote = byId('watershed-trace-note');
  const lookupStatus = byId('watershed-lookup-status');
  const exportMenu = byId('watershed-export'), exportStatus = byId('watershed-export-status');
  const exportButtons = [...exportMenu.querySelectorAll('[data-watershed-export]')];
  const terrainPanel = byId('watershed-terrain-panel'), terrainFrame = byId('watershed-terrain-frame');
  const terrainStatus = byId('watershed-terrain-status'), terrainNote = byId('watershed-terrain-note');
  const terrainScale = byId('watershed-terrain-scale'), terrainReset = byId('watershed-terrain-reset');
  const view2D = byId('watershed-show-map'), view3D = byId('watershed-show-terrain');
  const viewBuildings = byId('watershed-show-settlements');
  const settlementsPanel = byId('watershed-settlements-panel');
  const views = {map: view2D, terrain: view3D, buildings: viewBuildings};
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
  const tributaryLayer = L.geoJSON(tributaries, {pane: 'watershed-river', interactive: false,
    style: {weight: 1.2, color: '#45a7bf', opacity: .9}});
  L.geoJSON(mainstem, {pane: 'watershed-river', interactive: false, style: {weight: 3.5, color: '#f7fafc'}}).addTo(map);
  L.geoJSON(mainstem, {pane: 'watershed-river', interactive: false, style: {weight: 1.8, color: '#075c83'}}).addTo(map);

  const overview = basinLayer(basins, inspect);
  let active = overview, detailed, levelRequest = 0;
  overview.layer.addTo(map);
  map.attributionControl.addAttribution(`<a href="${subbasinSource}">BasinATLAS</a> · <a href="${riverSource}">Natural Earth river line</a>`);
  L.control.scale({imperial: false}).addTo(map);

  const marker = L.circleMarker([0, 0], {radius: 6, color: '#fff', weight: 2, fillColor: '#B91C1C', fillOpacity: 1,
    pane: 'watershed-river', interactive: false});
  let selected, point, elevation, elevationFailed = false, ready = false, representative = false;
  let upstreamUnits = [], highlighted = [];
  let exporting = false;
  let terrain, terrainScope, viewRevision = 0;
  let buildings, buildingsRequest;

  function labelTerrain() {
    if (!terrainScope) return;
    const suffix = terrainScope.id ? ' ' + terrainScope.id : '';
    byId('watershed-terrain-scope').textContent = t(terrainScope.label) + suffix;
    if (terrain) {
      const spacing = new Intl.NumberFormat(locale()).format(terrain.spacingKm);
      byId('watershed-terrain-grid').textContent = t('atlas-terrain-grid') + ' · ' + spacing + ' km.';
    }
  }

  async function showView(mode) {
    const revision = ++viewRevision;
    const isCurrent = () => revision === viewRevision;
    byId('watershed-map-panel').hidden = mode !== 'map';
    byId('watershed-view').dataset.display = mode;
    terrainPanel.hidden = mode !== 'terrain';
    settlementsPanel.hidden = mode !== 'buildings';
    for (const [view, button] of Object.entries(views)) {
      button.setAttribute('aria-pressed', String(mode === view));
    }
    terrain?.dispose();
    terrain = undefined;
    terrainFrame.replaceChildren();
    buildingsRequest?.abort();
    buildings?.dispose();
    buildings = undefined;
    if (mode === 'buildings') {
      const status = byId('settlement-status');
      statusText(status, 'atlas-settlement-loading');
      buildingsRequest = new AbortController();
      const {signal} = buildingsRequest;
      try {
        const {showSettlements} = await import('./watershed-settlements.js');
        if (isCurrent()) {
          const extent = bounds.pad(.12);
          const result = await showSettlements({
            point: point && [point.lng, point.lat],
            bounds: [[extent.getWest(), extent.getSouth()], [extent.getEast(), extent.getNorth()]],
            signal,
          });
          if (isCurrent()) buildings = result;
          else result?.dispose();
        }
      } catch (error) {
        if (!isCurrent()) return;
        console.error(error);
        statusText(status, 'atlas-settlement-error');
      }
    }
    if (mode !== 'terrain') return;

    const areas = selected ? [selected, ...highlighted] : [];
    const terrainBounds = areas.length ? L.latLngBounds(areas.flatMap(area =>
      [area.getBounds().getSouthWest(), area.getBounds().getNorthEast()])) : bounds;
    const label = highlighted.length ? 'atlas-terrain-upstream' : selected ? 'atlas-terrain-subbasin' : 'atlas-terrain-full';
    terrainScope = {label, id: selected?.feature.id};
    labelTerrain();
    terrainScale.disabled = true;
    terrainReset.disabled = true;
    terrainNote.hidden = true;
    statusText(terrainStatus, 'atlas-terrain-loading');

    try {
      const [grid, {renderTerrain}] = await Promise.all([elevationPending, import('./watershed-terrain.js')]);
      if (!isCurrent()) return;
      const scene = element('div', null, 'watershed-terrain-scene');
      scene.tabIndex = 0;
      scene.setAttribute('aria-label', t('atlas-watershed-3d'));
      scene.setAttribute('aria-describedby', 'watershed-terrain-note');
      terrainFrame.replaceChildren(scene);
      const result = await renderTerrain(scene, {elevation: grid, bounds: terrainBounds,
        geometries: areas.map(area => area.feature.geometry), rivers: mainstem, palette}, isCurrent);
      if (!isCurrent()) {
        result?.dispose();
        return;
      }
      if (!result) {
        terrainFrame.replaceChildren();
        statusText(terrainStatus, 'atlas-terrain-empty');
        return;
      }
      terrain = result;
      terrainScale.value = String(terrain.exaggeration);
      terrainScale.disabled = false;
      terrainReset.disabled = false;
      terrainStatus.hidden = true;
      terrainNote.hidden = false;
      byId('watershed-terrain-river').hidden = !terrain.riverVisible;
      labelTerrain();
    } catch (error) {
      if (!isCurrent()) return;
      console.error(error);
      terrainFrame.replaceChildren();
      statusText(terrainStatus, 'atlas-terrain-error');
    }
  }

  function syncExportControls() {
    for (const button of exportButtons) {
      const scope = button.dataset.watershedExport;
      button.hidden = (scope === 'selected' && !selected) || (scope === 'upstream' && !highlighted.length);
      button.disabled = exporting || active.level !== Number(level.value);
    }
  }

  async function exportShapefile(scope) {
    if (exporting || active.level !== Number(level.value)) return;
    if ((scope !== 'level' && !selected) || (scope === 'upstream' && !highlighted.length)) return;
    const units = scope === 'level' ? [...active.areas.values()] : [selected];
    if (scope === 'upstream') units.push(...highlighted);
    const selection = {features: units.map(unit => unit.feature), level: active.level, scope, selectedId: selected?.feature.id};
    exporting = true;
    syncExportControls();
    statusText(exportStatus, 'atlas-watershed-export-busy');
    try {
      const {watershedArchive} = await import('./watershed-shapefile.js');
      const {name, blob} = await watershedArchive(selection);
      downloadBlob(blob, name);
      statusText(exportStatus, 'atlas-watershed-export-ready');
    } catch (error) {
      console.error(error);
      statusText(exportStatus, 'atlas-watershed-export-error');
    } finally {
      exporting = false;
      syncExportControls();
    }
  }

  function findArea(latLng) {
    for (const area of active.areas.values()) {
      if (area.getBounds().contains(latLng) && contains(latLng, area.feature.geometry)) return area;
    }
  }

  function row(fields, key, value) {
    fields.append(element('dt', t(key)), element('dd', value));
  }

  function renderProfile(record, format) {
    const profile = byId('watershed-profile'), fields = byId('watershed-profile-fields');
    profile.hidden = !record;
    fields.replaceChildren();
    if (!record) return;
    row(fields, 'atlas-watershed-detail', t(active.level === 8 ? 'atlas-watershed-level8' : 'atlas-watershed-level6'));
    row(fields, 'atlas-watershed-pfaf', String(record.PFAF_ID));
    if (record.parent_level6_id) row(fields, 'atlas-watershed-parent', String(record.parent_level6_id));
    row(fields, 'atlas-watershed-upstream-units', format(upstreamUnits.length));
    for (const [field, key, scale, unit] of [
      ['ele_mt_sav', 'atlas-watershed-mean-elevation', 1, ' m'],
      ['slp_dg_sav', 'atlas-watershed-slope', .1, '°'],
      ['pre_mm_syr', 'atlas-watershed-rainfall', 1, ' mm'],
    ]) {
      const sourceValue = record[field];
      row(fields, key, Number.isFinite(sourceValue) && sourceValue !== -9999 ? format(sourceValue * scale) + unit : '—');
    }
  }

  function renderInspection() {
    if (!point) return;
    const formatter = new Intl.NumberFormat(locale(), {maximumFractionDigits: 1});
    const coords = new Intl.NumberFormat(locale(), {maximumFractionDigits: 4, useGrouping: false});
    const record = selected?.feature.properties;
    const label = byId('watershed-inspection-title');
    label.textContent = record ? `${t('atlas-watershed-subbasin')} ${record.HYBAS_ID}` : t('atlas-watershed-outside');
    const fields = byId('watershed-fields');
    fields.replaceChildren();
    row(fields, representative ? 'atlas-watershed-map-point' : 'atlas-watershed-coordinate',
      `${coords.format(point.lat)}, ${coords.format(point.lng)}`);
    const height = selected ? elevation?.sample(point) : null;
    row(fields, 'atlas-watershed-legend', Number.isFinite(height) ? `${formatter.format(height)} m` : t('atlas-watershed-no-height'));
    if (record) {
      row(fields, 'atlas-watershed-area', `${formatter.format(record.SUB_AREA)} km²`);
      row(fields, 'atlas-watershed-upstream', `${formatter.format(record.UP_AREA)} km²`);
      if (record.ENDO) row(fields, 'atlas-watershed-drainage', t('atlas-watershed-endorheic'));
      const source = element('dd');
      source.append(link(record.source_url, 'BasinATLAS'));
      if (Number.isFinite(height)) source.append(' · ', link(elevation.data.source_url, demName));
      fields.append(element('dt', t('atlas-watershed-source')), source);
    }
    zoom.hidden = !selected;
    downstream.hidden = !record || !active.areas.has(nextBasin(record));
    upstream.hidden = upstreamUnits.length === 0;
    renderProfile(record, value => formatter.format(value));
    byId('watershed-inspection').hidden = false;
  }

  function clearTrace() {
    for (const area of highlighted) active.layer.resetStyle(area);
    highlighted = [];
    upstream.setAttribute('aria-pressed', 'false');
    traceNote.hidden = true;
    syncExportControls();
  }

  function inspect(latLng, area = findArea(latLng), useRepresentativePoint = false) {
    clearTrace();
    if (selected) active.layer.resetStyle(selected);
    point = latLng;
    selected = area;
    representative = useRepresentativePoint;
    upstreamUnits = upstreamOf(area, active);
    marker.setLatLng(latLng).addTo(map);
    if (area) area.setStyle({color: '#991B1B', weight: 2.8, opacity: 1, fillColor: '#fff', fillOpacity: .07}).bringToFront();
    renderInspection();
    syncExportControls();
  }

  function openArea(area) {
    const [lon, lat] = area.feature.properties.map_label_point;
    map.fitBounds(area.getBounds(), {padding: [22, 22], animate: false});
    inspect(L.latLng(lat, lon), area, true);
  }

  async function activateLevel(requested) {
    const revision = ++levelRequest;
    levelStatus.hidden = true;
    syncExportControls();
    if (active.level === requested) return true;
    let dataset = overview;
    if (requested === 8) {
      statusText(levelStatus, 'atlas-watershed-detail-loading');
      detailed ??= fetchFile('data/mekong-watersheds-level8.geojson').then(response => response.json())
        .then(data => basinLayer(data, inspect)).catch(error => { detailed = undefined; throw error; });
      try {
        dataset = await detailed;
      } catch (error) {
        console.error(error);
        if (revision === levelRequest) {
          level.value = String(active.level);
          statusText(levelStatus, 'atlas-watershed-detail-error');
          syncExportControls();
        }
        return false;
      }
    }
    if (revision !== levelRequest) return false;
    clearTrace();
    if (selected) active.layer.resetStyle(selected);
    active.layer.remove();
    active = dataset;
    selected = undefined;
    if (basinToggle.checked) active.layer.addTo(map);
    levelStatus.hidden = true;
    if (point) inspect(point, undefined, representative);
    syncExportControls();
    const url = new URL(location.href);
    if (url.searchParams.get('view') === 'watershed') {
      if (requested === 8) url.searchParams.set('level', '8');
      else url.searchParams.delete('level');
      history.replaceState(null, '', url);
    }
    return true;
  }

  function toggleUpstream() {
    if (highlighted.length) {
      clearTrace();
      return;
    }
    if (!selected || !upstreamUnits.length) return;
    basinToggle.checked = true;
    active.layer.addTo(map);
    const extent = L.latLngBounds(selected.getBounds().getSouthWest(), selected.getBounds().getNorthEast());
    for (const area of upstreamUnits) {
      area.setStyle({color: '#4338ca', weight: .9, opacity: .85, fillColor: '#766bdd', fillOpacity: .45});
      extent.extend(area.getBounds());
    }
    highlighted = upstreamUnits;
    upstream.setAttribute('aria-pressed', 'true');
    traceNote.hidden = false;
    syncExportControls();
    selected.bringToFront();
    map.fitBounds(extent, {padding: [26, 26], animate: false});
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
  for (const [view, button] of Object.entries(views)) {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'false') showView(view);
    });
    button.disabled = false;
  }
  terrainScale.addEventListener('change', () => terrain?.setScale(Number(terrainScale.value)));
  terrainReset.addEventListener('click', () => terrain?.reset());
  for (const button of exportButtons) {
    button.addEventListener('click', () => exportShapefile(button.dataset.watershedExport));
  }
  syncExportControls();
  exportMenu.hidden = false;
  byId('watershed-center').addEventListener('click', () => inspect(map.getCenter()));
  byId('watershed-fit').addEventListener('click', fitBasin);
  zoom.addEventListener('click', () => map.fitBounds(selected.getBounds(), {padding: [22, 22], animate: false}));
  downstream.addEventListener('click', () => openArea(active.areas.get(nextBasin(selected.feature.properties))));
  upstream.addEventListener('click', toggleUpstream);
  level.addEventListener('change', () => {
    lookupStatus.hidden = true;
    activateLevel(Number(level.value));
  });
  byId('watershed-find').addEventListener('submit', async event => {
    event.preventDefault();
    const id = byId('watershed-query').value.trim();
    const requested = Number(id.slice(1, 3));
    lookupStatus.hidden = true;
    if (/^4(?:06|08)\d{7}$/.test(id)) {
      level.value = String(requested);
      if (!(await activateLevel(requested))) return;
      const area = active.areas.get(Number(id));
      if (area) {
        openArea(area);
        return;
      }
    }
    statusText(lookupStatus, 'atlas-watershed-not-found');
  });
  basinToggle.addEventListener('change', () => {
    if (basinToggle.checked) active.layer.addTo(map);
    else {
      clearTrace();
      active.layer.remove();
    }
  });
  byId('watershed-show-tributaries').addEventListener('change', event => {
    if (event.target.checked) tributaryLayer.addTo(map);
    else tributaryLayer.remove();
  });
  demToggle.addEventListener('change', syncElevation);
  byId('watershed-view').addEventListener('click', event => {
    if (event.target.closest('a[href="#watershed-sources"]')) byId('watershed-sources').open = true;
  });
  document.addEventListener('mekong-language', () => {
    renderInspection();
    labelTerrain();
    terrain?.setLanguage();
    terrainFrame.firstElementChild?.setAttribute('aria-label', t('atlas-watershed-3d'));
  });
  new ResizeObserver(resize).observe(node);
  resize();
  if (new URLSearchParams(location.search).get('level') === '8') {
    level.value = '8';
    activateLevel(8);
  }

  byId('watershed-colors').style.background = colors;
  byId('watershed-ticks').append(...[0, 2000, 4000, 6500].map(value => {
    const tick = element('span', String(value));
    tick.style.left = value / 65 + '%';
    return tick;
  }));
  const initialView = new URLSearchParams(location.search).get('terrain');
  if (initialView === '3d') showView('terrain');
  if (initialView === 'buildings') showView('buildings');
  try {
    elevation = await elevationPending;
    status.hidden = true;
    syncElevation();
    renderInspection();
  } catch (error) {
    console.error(error);
    elevationFailed = true;
    statusText(status, 'atlas-watershed-dem-error');
  }
}
