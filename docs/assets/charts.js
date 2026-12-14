import {byId, count, countries, countryLabel, downloadCSV, element, label, link, options, tablePanel} from './common.js';
import {t} from './language.js';

const countryOptions = Object.entries(countries);
export const materials = {surface_water: 'Surface water', sediment: 'Sediment', biofilm: 'Biofilm'};
const names = {ph: 'pH', e_coli: 'E. coli', specific_conductance_at_25c: 'Specific conductance at 25 °C'};
const palette = ['#256681', '#1e7c6e', '#765395', '#7c592d', '#21599e', '#634553', '#4c585a', '#506d30'];
const eventColors = {'Documented fish observation': '#B91C1C', 'Reported laboratory finding': '#236780', 'Reported sighting or event': '#65508d', 'Unresolved or disputed report': '#845617'};
export const parameterLabel = value => t(names[value] || label(value));
export const iso = /^\d{4}-\d{2}-\d{2}$/;
export const safe = value => String(value ?? '').replace(/[&<>]/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[char]);
export const isLimit = row => ['<', '<=', '≤', 'not_detected'].includes(row.qualifier);
export const isNumber = value => value !== '' && value != null && Number.isFinite(Number(value));
export const isQuantified = row => ['', '='].includes(row.qualifier) && isNumber(row.value_numeric);

export function dateWindow(row, exact, start, end) {
  if (iso.test(row[exact] || '')) return [row[exact], row[exact]];
  return [iso.test(row[start] || '') ? row[start] : '', iso.test(row[end] || '') ? row[end] : ''];
}

export const waterWindow = row => dateWindow(row, 'sample_date', 'sampling_start_date', 'sampling_end_date');
const fishWindow = row => dateWindow(row, 'observation_date', 'observation_start_date', 'observation_end_date');

export function windowLabel([from, to]) {
  if (from && to) return from === to ? from : `${from} – ${to}`;
  if (from) return `${t('From')} ${from}`;
  if (to) return `${t('By')} ${to}`;
  return t('Date unavailable');
}

export function dateMatches([from, to], lower, upper) {
  if (!lower && !upper) return true;
  if (!from && !to) return false;
  return (!lower || (to || from) >= lower) && (!upper || (from || to) <= upper);
}

export function values(rows, key, display = label) {
  return [...new Set(rows.map(row => row[key]).filter(Boolean))].sort((a, b) => display(a).localeCompare(display(b))).map(value => [value, display(value)]);
}

export function evidenceLink(row) {
  const container = element('div');
  container.append(link(row.source_url, t('Publisher')));
  if (row.source_locator) container.append(element('span', row.source_locator, 'subline'));
  if (row.primary_source_url) {
    const primary = element('div', null, 'subline');
    primary.append(link(row.primary_source_url, t('Original monitoring report')));
    if (row.primary_source_locator) primary.append(element('span', row.primary_source_locator, 'subline'));
    container.append(primary);
  }
  return container;
}

export function plot(id, traces, layout = {}, message = 'No public records match the selected filters.') {
  const chart = byId(`${id}-plot`);
  const empty = byId(`${id}-empty`);
  const image = byId(`${id}-image`);
  chart.hidden = !traces.length;
  empty.hidden = !!traces.length;
  if (image) image.disabled = !traces.length;
  if (!traces.length) {
    empty.textContent = t(message);
    return;
  }
  function fail(message) {
    chart.hidden = true;
    empty.hidden = false;
    empty.textContent = t(message);
    if (image) image.disabled = true;
  }
  if (!window.Plotly) {
    fail('The chart library could not load. The source records and CSV downloads remain available.');
    return;
  }
  const grid = {gridcolor: '#E2E8F0', linecolor: '#CBD5E1', automargin: true, zeroline: false};
  const {xaxis = {}, yaxis = {}, ...settings} = layout;
  Plotly.react(chart, traces, {
    autosize: true, height: 400, margin: {t: 18, r: 22, b: 58, l: 62}, hovermode: 'closest',
    paper_bgcolor: '#fff', plot_bgcolor: '#fff',
    font: {family: 'Inter, Myanmar Sangam MN, Thonburi, system-ui, sans-serif', color: '#334155', size: 12},
    hoverlabel: {bgcolor: 'white', bordercolor: '#CBD5E1', font: {color: '#111827', size: 13}},
    showlegend: false, ...settings,
    xaxis: {type: 'date', tickformat: '%b %Y', title: {text: t('Date')}, ...grid, ...xaxis},
    yaxis: {...grid, ...yaxis},
  }, {responsive: true, displaylogo: false, scrollZoom: false, modeBarButtonsToRemove: ['toImage', 'lasso2d', 'select2d']}).catch(() => {
    fail('The chart could not be displayed. Review the source records below.');
  });
}

export function records(section, columns, version, file) {
  const show = tablePanel(byId(`${section}-table`), byId(`${section}-pagination`), columns);
  const button = byId(`${section}-download`);
  const image = byId(`${section}-image`);
  let filtered = [];
  button.addEventListener('click', () => downloadCSV(filtered, `${file}-v${version}.csv`));
  image?.addEventListener('click', async () => {
    try {
      await Plotly.downloadImage(byId(`${section}-plot`), {format: 'png', filename: `${file}-v${version}`, scale: 2});
    } catch {
      byId(`${section}-rows`).textContent = t('The image could not be exported.');
    }
  });
  return rows => {
    filtered = rows;
    byId(`${section}-rows`).textContent = `${count(rows.length)} ${t('source records')}`;
    button.disabled = !rows.length;
    show(rows);
  };
}

function roundNumber(row) {
  return row.source_id === 'zenodo-pcd' ? Number(row.sample_id.match(/-r(\d+)$/i)?.[1]) : NaN;
}

export function stationSeries(rows) {
  const stations = new Map();
  for (const row of rows) {
    const key = row.site_id || row.site_name;
    if (!stations.has(key)) stations.set(key, []);
    const [first, last] = waterWindow(row);
    stations.get(key).push({row, first, last, round: roundNumber(row)});
  }

  const traces = [];
  const riverNames = new Set();
  for (const points of stations.values()) {
    const river = points[0].row.river_name || t('River unspecified');
    const color = palette[[...river].reduce((seed, char) => (seed * 31 + char.codePointAt(0)) >>> 0, 0) % palette.length];
    points.sort((a, b) => a.first.localeCompare(b.first) || a.round - b.round);
    const line = {type: 'scatter', mode: 'lines', x: [], y: [], line: {color, width: 1.35}, hoverinfo: 'skip', showlegend: false, legendgroup: river, meta: 'consecutive-rounds'};
    for (let index = 1; index < points.length; index += 1) {
      const [before, after] = points.slice(index - 1, index + 1);
      if (!(after.round === before.round + 1 && before.last && after.first && before.last < after.first)) continue;
      if (!isQuantified(before.row) || !isQuantified(after.row)) continue;
      if (line.x.at(-1) !== before.first) {
        line.x.push(null, before.first);
        line.y.push(null, Number(before.row.value_numeric));
      }
      line.x.push(after.first);
      line.y.push(Number(after.row.value_numeric));
    }
    if (line.x.length) traces.push(line);
    for (const censored of [false, true]) {
      const group = points.filter(({row, first, last}) => first && last &&
        (censored ? isLimit(row) && isNumber(row.reporting_limit) : isQuantified(row)));
      if (!group.length) continue;
      const span = group.map(point => Date.parse(point.last) - Date.parse(point.first));
      traces.push({
        type: 'scatter', mode: 'markers', name: safe(river), legendgroup: river, showlegend: !riverNames.has(river),
        x: group.map(point => point.first), y: group.map(({row}) => Number(censored ? row.reporting_limit : row.value_numeric)),
        marker: {color, symbol: censored ? 'triangle-down-open' : 'circle', size: censored ? 8 : 6, opacity: .85, line: {width: censored ? 1.45 : 0}},
        error_x: {type: 'data', symmetric: false, array: span, arrayminus: span.map(() => 0), visible: span.some(Number), width: 0, color, thickness: .8},
        customdata: group.map(({row, first, last}) => [safe(row.site_name), safe(windowLabel([first, last])), safe(row.result_as_reported), safe(row.unit_as_reported || row.unit_normalized), safe(t(row.evidence_status)), safe(t(censored ? 'Reporting limit' : 'Reported result'))]),
        hovertemplate: '%{customdata[0]}<br>%{customdata[1]}<br>%{customdata[5]} · %{customdata[2]} %{customdata[3]}<br>%{customdata[4]}<extra></extra>',
      });
      riverNames.add(river);
    }
  }
  return traces;
}

const pcdManual = 'https://www.pcd.go.th/wp-content/uploads/2020/04/pcdnew-2020-04-21_09-32-00_948434.pdf#page=8';
const pcdCampaign = 'https://www.pcd.go.th/wp-content/uploads/2025/08/pcdnew-2025-08-16_12-13-56_956339.pdf#page=14';
const surfaceReferences = {arsenic: 0.010, lead: 0.050, manganese: 1.0};
export function referenceFor(rows, parameter, material, unit) {
  if (!rows.length || rows.some(row => row.location_country_code !== 'TH')) return null;
  if (parameter === 'arsenic' && material === 'surface_water' && unit === 'mg/L' &&
    rows.every(row => ['zenodo-pcd', 'office9-nov-2026'].includes(row.source_id)) &&
    rows.some(row => row.source_id === 'office9-nov-2026')) {
    return {value: 0.010, text: 'office9-arsenic-reference', url: 'https://epo09.pcd.go.th/th/news/detail/194560'};
  }
  if (rows.some(row => row.source_id !== 'zenodo-pcd')) return null;
  if (material === 'surface_water' && unit === 'mg/L' && Object.hasOwn(surfaceReferences, parameter)) {
    return {value: surfaceReferences[parameter], text: 'Thai PCD surface water classes 2–4 reference', url: parameter === 'arsenic' ? pcdCampaign : pcdManual};
  }
  if (material === 'sediment' && unit === 'mg/kg' && parameter === 'arsenic' && rows.every(row => row.basis === 'dry_weight')) {
    return {value: 10, text: 'Thai PCD benthic protection reference, dry weight', url: pcdCampaign};
  }
  return null;
}

export function startWater(rows, release) {
  const fields = Object.fromEntries(['country', 'matrix', 'river', 'site', 'parameter', 'unit', 'from', 'to'].map(key => [key, byId(`water-${key}`)]));
  options(fields.country, countryOptions, {all: 'All countries', preferred: 'TH'});
  const show = records('water', [
    ['Station', row => row.site_name], ['Sampling date or window', row => windowLabel(waterWindow(row))],
    ['Reported result', row => `${row.result_as_reported} ${row.unit_as_reported || row.unit_normalized}`.trim()],
    ['Reporting limit', row => row.reporting_limit], ['Verification', row => t(row.evidence_status)], ['Source and locator', evidenceLink],
  ], release.version, 'water-measurements');
  function draw() {
    const location = rows.filter(row => !fields.country.value || row.location_country_code === fields.country.value);
    options(fields.matrix, values(location, 'matrix', value => materials[value] || label(value)), {all: null, preferred: 'surface_water'});
    const material = location.filter(row => row.matrix === fields.matrix.value);
    options(fields.river, values(material, 'river_name', value => value), {all: 'All waterways'});
    const river = material.filter(row => !fields.river.value || row.river_name === fields.river.value);
    const staffNames = new Map(river.map(row => [row.site_id, row.site_name]));
    options(fields.site, values(river, 'site_id', key => staffNames.get(key)), {all: 'All stations'});
    const station = river.filter(row => !fields.site.value || row.site_id === fields.site.value);
    options(fields.parameter, values(station, 'analyte_normalized', parameterLabel), {all: null, preferred: 'arsenic'});
    const analyte = station.filter(row => row.analyte_normalized === fields.parameter.value);
    options(fields.unit, values(analyte, 'unit_normalized', unit => unit), {all: null});
    const lower = fields.from.value, upper = fields.to.value;
    const invalid = lower && upper && lower > upper;
    const selected = invalid ? [] : analyte.filter(row => row.unit_normalized === fields.unit.value && dateMatches(waterWindow(row), lower, upper));
    const traces = stationSeries(selected);
    const points = traces.filter(trace => trace.mode === 'markers').reduce((sum, trace) => sum + trace.x.length, 0);
    const limits = traces.filter(trace => trace.marker?.symbol === 'triangle-down-open').reduce((sum, trace) => sum + trace.x.length, 0);
    const units = fields.unit.value;
    const parameter = parameterLabel(fields.parameter.value);
    const measure = parameter ? `${parameter}${units ? ` (${units === '1' ? t('unitless') : units})` : ''}` : t('Station measurements');
    const ref = referenceFor(selected, fields.parameter.value, fields.matrix.value, units);
    const note = byId('water-reference');
    note?.replaceChildren();
    if (ref && note) note.append(element('span', `${t(ref.text)} · ${ref.value} ${units} · `), link(ref.url, t('Published standard')));
    const span = selected.flatMap(waterWindow).filter(Boolean).sort();
    byId('water-count').textContent = `${measure} · ${count(points)} ${t('plotted of')} ${count(selected.length)} ${t('records')}${limits ? ` · ${count(limits)} ${t('below reporting limit')}` : ''} · ${windowLabel([span[0], span.at(-1)])} · v${release.version}`;
    const riverLegend = traces.filter(trace => trace.showlegend).length;
    plot('water', traces, {
      showlegend: riverLegend > 1 && riverLegend <= 8, legend: {orientation: 'h', y: -.26},
      margin: {t: 18, r: 22, b: 100, l: 62},
      xaxis: {title: {text: t('Sampling date or window')}},
      yaxis: {title: {text: measure}},
      shapes: ref ? [{type: 'line', xref: 'paper', x0: 0, x1: 1, y0: ref.value, y1: ref.value, line: {color: '#B91C1C', width: 1.7, dash: 'dash'}}] : [],
    }, invalid ? 'Choose an end date on or after the start date.' : location.length ? 'No dated measurements with plottable values match the selection.' : 'No public station measurements are available for this selection. See Data Sources for coverage.');
    show(selected);
  }
  byId('water-filters').addEventListener('change', draw);
  byId('water-filters').addEventListener('submit', event => event.preventDefault());
  byId('water-reset').addEventListener('click', () => {
    for (const item of Object.values(fields)) item.value = '';
    fields.country.value = 'TH';
    draw();
  });
  document.addEventListener('mekong-language', () => {options(fields.country, countryOptions, {all: 'All countries'}); draw();});
  draw();
}

export function startFish(rows, release, {preferredStatus = ''} = {}) {
  const country = byId('fish-country'), status = byId('fish-status');
  const from = byId('fish-from'), to = byId('fish-to');
  function labels() {
    options(country, countryOptions, {all: 'All countries'});
    options(status, values(rows, 'evidence_status', value => value), {all: 'All evidence statuses'});
  }
  labels();
  if ([...status.options].some(option => option.value === preferredStatus)) status.value = preferredStatus;
  const show = records('fish', [
    ['Event ID', row => row.event_id], ['Location', row => `${countryLabel(row.location_country_code)} · ${row.site_name || t('Reach unspecified')}`],
    ['Observation date or window', row => windowLabel(fishWindow(row))],
    ['Observation type', row => t(label(row.event_type))], ['Evidence status', row => t(row.evidence_status)], ['Source and locator', evidenceLink],
  ], release.version, 'fish-observations');
  function draw() {
    const invalid = from.value && to.value && from.value > to.value;
    const selected = invalid ? [] : rows.filter(row => (!country.value || row.location_country_code === country.value) && (!status.value || row.evidence_status === status.value) && dateMatches(fishWindow(row), from.value, to.value));
    const groups = new Map();
    for (const row of selected) {
      const [first, last] = fishWindow(row);
      if (!first && !last) continue;
      if (!groups.has(row.evidence_status)) groups.set(row.evidence_status, []);
      groups.get(row.evidence_status).push({row, first, last});
    }
    const traces = [...groups.entries()].map(([statusName, items]) => ({
      type: 'scatter', mode: 'markers', name: t(statusName), x: items.map(({first, last}) => first || last),
      y: items.map(({row}) => countryLabel(row.location_country_code)),
      marker: {color: eventColors[statusName] || '#64748B', size: 11, symbol: items.map(({first, last}) => !first || !last ? 'diamond-open' : 'circle')},
      error_x: {type: 'data', symmetric: false, array: items.map(({first, last}) => first && last ? Date.parse(last) - Date.parse(first) : 0), arrayminus: items.map(() => 0), width: 0, thickness: 1},
      customdata: items.map(({row, first, last}) => [safe(row.event_id), safe(row.site_name), safe(windowLabel([first, last])), safe(t(label(row.event_type)))]),
      hovertemplate: '%{customdata[0]}<br>%{customdata[1]}<br>%{customdata[2]}<br>%{customdata[3]}<extra>%{fullData.name}</extra>',
    }));
    const points = traces.reduce((sum, trace) => sum + trace.x.length, 0);
    const span = selected.flatMap(fishWindow).filter(Boolean).sort();
    byId('fish-count').textContent = `${count(selected.length)} ${t('distinct event records')} · ${count(points)} ${t('with a date or bound')} · ${windowLabel([span[0], span.at(-1)])} · v${release.version}`;
    plot('fish', traces, {showlegend: true, legend: {orientation: 'h', y: -.28}, margin: {l: 80, r: 25, t: 18, b: 120}, yaxis: {type: 'category', title: {text: t('Country')}}}, invalid ? 'Choose an end date on or after the start date.' : 'No dated fish events match. Undated reports remain in the source records.');
    show(selected);
  }
  byId('fish-filters').addEventListener('change', draw);
  byId('fish-filters').addEventListener('submit', event => event.preventDefault());
  byId('fish-reset').addEventListener('click', () => {
    country.value = from.value = to.value = '';
    status.value = [...status.options].some(option => option.value === preferredStatus) ? preferredStatus : '';
    draw();
  });
  document.addEventListener('mekong-language', () => {labels(); draw();});
  draw();
}

export function showFailure(section) {
  byId(`${section}-count`).textContent = t('The public data could not load.');
  const empty = byId(`${section}-empty`);
  empty.hidden = false;
  empty.textContent = t('Reload the page or open the complete public CSV to inspect the source records.');
}
