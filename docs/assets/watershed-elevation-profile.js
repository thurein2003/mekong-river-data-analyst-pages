import {plot} from './charts.js';
import {byId, downloadCSV} from './common.js';
import {locale, t} from './language.js';

let plotly;
function loadPlotly() {
  if (globalThis.Plotly) return Promise.resolve();
  return plotly ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('./plotly-cartesian-3.4.0.min.js', import.meta.url);
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error('Elevation profile chart library unavailable'));
    };
    document.head.append(script);
  }).catch(error => {
    plotly = undefined;
    throw error;
  });
}

function transect(start, end, elevation) {
  const {bounds: [west, south, east, north], cell_size: cell} = elevation.data;
  const crs = L.CRS.EPSG3857, a = crs.project(start), b = crs.project(end);
  const stops = [0, 1];
  // Split at every crossed raster edge, including the edges of the grid.
  for (const [origin, target, low, high] of [[a.x, b.x, west, east], [a.y, b.y, south, north]]) {
    if (origin === target) continue;
    const first = Math.max(0, Math.ceil((Math.min(origin, target) - low) / cell));
    const last = Math.min(Math.round((high - low) / cell), Math.floor((Math.max(origin, target) - low) / cell));
    for (let index = first; index <= last; index += 1) {
      const fraction = (low + index * cell - origin) / (target - origin);
      if (fraction > 0 && fraction < 1) stops.push(fraction);
    }
  }
  const coordinates = fraction => crs.unproject(L.point(a.x + (b.x - a.x) * fraction, a.y + (b.y - a.y) * fraction));
  const intervals = [];
  let distance = 0, previous = 0;
  for (const stop of stops.sort((x, y) => x - y)) {
    if (stop - previous < 1e-10) continue;
    const next = distance + coordinates(previous).distanceTo(coordinates(stop)) / 1000;
    const middle = coordinates((previous + stop) / 2);
    intervals.push({from: distance, to: next, middle, height: elevation.sample(middle)});
    distance = next;
    previous = stop;
  }
  return intervals;
}

export function elevationProfile(map, getElevation) {
  const panel = byId('elevation-profile'), status = byId('elevation-profile-status');
  const startButton = byId('elevation-profile-start'), center = byId('elevation-profile-center');
  const results = byId('elevation-profile-data');
  const chart = byId('elevation-profile-plot'), empty = byId('elevation-profile-empty');
  const layers = L.layerGroup().addTo(map);
  let start, intervals = [], drawing = false, revision = 0;

  function message(key) {
    status.dataset.i18n = key;
    status.textContent = t(key);
    status.hidden = !key;
  }

  function setDrawing(value) {
    drawing = value;
    startButton.setAttribute('aria-pressed', String(value));
    center.hidden = !value;
    map.getContainer().classList.toggle('profile-drawing', value);
  }

  function clear() {
    revision += 1;
    layers.clearLayers();
    start = undefined;
    intervals = [];
    chart.hidden = empty.hidden = results.hidden = panel.hidden = true;
    setDrawing(false);
  }

  async function render() {
    if (!panel.offsetWidth) return;
    const renderRevision = ++revision;
    const valid = intervals.filter(row => row.height !== null).length;
    const length = intervals.at(-1).to;
    const format = new Intl.NumberFormat(locale(), {maximumFractionDigits: 2});
    byId('elevation-profile-coverage').textContent = t('atlas-profile-coverage')
      .replace('{length}', format.format(length)).replace('{valid}', format.format(valid)).replace('{total}', format.format(intervals.length));
    results.hidden = false;
    if (!valid) {
      plot('elevation-profile', [], {}, 'atlas-profile-no-data');
      return;
    }
    const x = intervals.flatMap(row => [row.from, row.to]);
    const y = intervals.flatMap(row => [row.height, row.height]);
    const labels = intervals.flatMap(row => {
      const label = row.height === null ? '' : `${t('atlas-profile-distance')} ${format.format(row.from)}–${format.format(row.to)} km<br>${t('atlas-profile-height')} ${format.format(row.height)} m`;
      return [label, label];
    });
    try {
      await loadPlotly();
    } catch (error) {
      if (renderRevision === revision) plot('elevation-profile', [], {}, 'atlas-profile-chart-error');
      return;
    }
    if (renderRevision !== revision || !panel.offsetWidth) return;
    plot('elevation-profile', [{
      type: 'scatter', mode: 'lines', x, y, connectgaps: false, text: labels,
      hovertemplate: '%{text}<extra></extra>', line: {color: '#B91C1C', width: 2.5},
    }], {
      height: 305, margin: {t: 14, r: 22, b: 58, l: 62},
      xaxis: {type: 'linear', tickformat: '', title: {text: t('atlas-profile-axis-distance')}, range: [0, length]},
      yaxis: {title: {text: t('atlas-profile-axis-height')}},
    });
  }

  function pick(point) {
    if (!drawing) return false;
    if (!start) {
      start = point;
      L.circleMarker(point, {radius: 6, color: '#991B1B', fillOpacity: 1, interactive: false})
        .bindTooltip('A', {permanent: true}).addTo(layers);
      message('atlas-profile-end');
      return true;
    }
    if (start.distanceTo(point) < 1) {
      message('atlas-profile-distinct');
      return true;
    }
    L.polyline([start, point], {color: '#991B1B', weight: 3, interactive: false}).addTo(layers);
    L.circleMarker(point, {radius: 6, color: '#991B1B', fillOpacity: 1, interactive: false})
      .bindTooltip('B', {permanent: true}).addTo(layers);
    intervals = transect(start, point, getElevation());
    setDrawing(false);
    message('');
    render();
    return true;
  }

  startButton.addEventListener('click', () => {
    const wasDrawing = drawing;
    clear();
    if (wasDrawing) return;
    setDrawing(true);
    panel.hidden = false;
    message('atlas-profile-start');
  });
  center.addEventListener('click', () => {
    pick(map.getCenter());
    (drawing ? center : startButton).focus({preventScroll: true});
  });
  byId('elevation-profile-clear').addEventListener('click', () => {
    clear();
    startButton.focus({preventScroll: true});
  });
  byId('elevation-profile-csv').addEventListener('click', () => {
    const {source_url, vertical_datum, cell_size, crs} = getElevation().data;
    downloadCSV(intervals.map(({from, to, middle, height}) => ({
      distance_from_km: from.toFixed(5), distance_to_km: to.toFixed(5),
      midpoint_latitude: middle.lat.toFixed(6), midpoint_longitude: middle.lng.toFixed(6),
      surface_elevation_m: height, status: height === null ? 'no_data' : 'dem_cell_value',
      grid_cell_size_m: cell_size, grid_crs: crs, vertical_datum, source_url,
    })), 'mekong-dem-elevation-profile.csv');
  });
  function refresh() {
    if (intervals.length) render();
  }
  document.addEventListener('mekong-language', refresh);
  return {pick, refresh};
}
