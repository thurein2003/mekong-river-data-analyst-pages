import {byId, count, countries, countryLabel, downloadCSV, element, label, link, options, recordsFor, releaseInfo, tablePanel} from './common.js';

const countryOptions = Object.entries(countries);
const materials = {surface_water: 'Surface water', sediment: 'Sediment', biofilm: 'Biofilm'};
const names = {ph: 'pH', e_coli: 'E. coli', specific_conductance_at_25c: 'Specific conductance at 25 °C'};
const palette = ['#991b34', '#27678c', '#66528f', '#916128', '#28776c', '#505262', '#a74368'];
const eventColors = {'Documented fish observation': '#991b34', 'Reported laboratory finding': '#27678c', 'Reported sighting or event': '#65508d', 'Unresolved or disputed report': '#845617'};
const parameterLabel = value => names[value] || label(value);
const iso = /^\d{4}-\d{2}-\d{2}$/;
const safe = value => String(value).replace(/[&<>]/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[char]);

function dateWindow(row, exact, start, end) {
  if (iso.test(row[exact] || '')) return [row[exact], row[exact]];
  return [iso.test(row[start] || '') ? row[start] : '', iso.test(row[end] || '') ? row[end] : ''];
}

function windowLabel([from, to]) {
  if (from && to) return from === to ? from : `${from} – ${to}`;
  if (from) return `From ${from}`;
  if (to) return `By ${to}`;
  return 'Date unavailable';
}

function dateMatches([from, to], lower, upper) {
  if (!lower && !upper) return true;
  if (!from && !to) return false;
  return (!lower || (to || from) >= lower) && (!upper || (from || to) <= upper);
}

function values(rows, key, display = label) {
  return [...new Set(rows.map(row => row[key]).filter(Boolean))].sort((a, b) => display(a).localeCompare(display(b))).map(value => [value, display(value)]);
}

function evidenceLink(row) {
  const container = element('div');
  container.append(link(row.source_url, 'Publisher'));
  if (row.source_locator) container.append(element('span', row.source_locator, 'subline'));
  if (row.primary_source_url) {
    const primary = element('div', null, 'subline');
    primary.append(link(row.primary_source_url, 'Original monitoring report'));
    if (row.primary_source_locator) primary.append(element('span', row.primary_source_locator, 'subline'));
    container.append(primary);
  }
  return container;
}

function plot(id, traces, layout, message) {
  const chart = byId(`${id}-plot`);
  const empty = byId(`${id}-empty`);
  chart.hidden = !traces.length;
  empty.hidden = !!traces.length;
  if (!traces.length) {
    empty.textContent = message;
    return;
  }
  if (!window.Plotly) {
    chart.hidden = true;
    empty.hidden = false;
    empty.textContent = 'The chart library could not load. The source records and CSV downloads remain available.';
    return;
  }
  Plotly.react(chart, traces, {
    autosize: true, height: 350, margin: {t: 27, r: 25, b: 60, l: 66}, hovermode: 'closest',
    font: {family: 'Arial, sans-serif', color: '#403a42', size: 12}, showlegend: false,
    xaxis: {type: 'date', gridcolor: '#eee9ec', title: {text: 'Date'}, automargin: true},
    yaxis: {gridcolor: '#eee9ec', automargin: true}, ...layout,
  }, {responsive: true, displaylogo: false, scrollZoom: false, modeBarButtonsToRemove: ['toImage', 'lasso2d', 'select2d']}).catch(() => {
    chart.hidden = true;
    empty.hidden = false;
    empty.textContent = 'The chart could not be displayed. Review the source records below.';
  });
}

function records(section, columns, version, file) {
  const show = tablePanel(byId(`${section}-table`), byId(`${section}-pagination`), columns);
  const button = byId(`${section}-download`);
  let filtered = [];
  button.addEventListener('click', () => downloadCSV(filtered, `${file}-v${version}.csv`));
  return rows => {
    filtered = rows;
    byId(`${section}-rows`).textContent = `${count(rows.length)} source records`;
    button.disabled = !rows.length;
    show(rows);
  };
}

function coverageCard(code, data) {
  const card = element('article', null, 'coverage-card');
  const list = element('dl');
  card.append(element('h3', countries[code]), list);
  for (const [title, total] of [['Environmental records', data.measurements], ['Fish event records', data.fish_events], ['News mentions', data.mentions]]) {
    const row = element('div', null, 'coverage-stat');
    row.append(element('dt', title), element('dd', count(total)));
    list.append(row);
  }
  const note = data.measurements ? `Environmental coverage ${windowLabel(data.water_span)}` : code === 'MM'
    ? 'No public station chemistry. The indexed fish-event report remains unresolved.'
    : 'No environmental measurements in the public release.';
  card.append(element('p', note, 'coverage-note'));
  return card;
}

function showCoverage(release) {
  const grid = byId('coverage');
  grid.replaceChildren(...['MM', 'TH', 'CN'].map(code => coverageCard(code, release.coverage[code])));
  const other = element('details', null, 'more-coverage');
  const extra = element('div', null, 'coverage-grid');
  extra.append(...['LA', 'KH', 'VN'].map(code => coverageCard(code, release.coverage[code])));
  other.append(element('summary', 'Other Mekong countries'), extra);
  grid.append(other);
}

function waterGraph(rows) {
  const stations = new Map();
  const standard = /^\d+(?:\.\d+)?$/;
  for (const row of rows) {
    const [first, last] = dateWindow(row, 'sample_date', 'sampling_start_date', 'sampling_end_date');
    const censored = ['<', '<=', '≤', 'not_detected'].includes(row.qualifier);
    const raw = censored ? row.reporting_limit : row.value_numeric;
    if (!first || !last || raw === '' || !Number.isFinite(Number(raw))) continue;
    if (!censored && !['', '='].includes(row.qualifier)) continue;
    const stationKey = row.site_id || row.site_name;
    if (!stations.has(stationKey)) stations.set(stationKey, {ordinary: [], limits: []});
    const group = censored ? 'limits' : 'ordinary';
    stations.get(stationKey)[group].push({row, first, last, number: Number(raw)});
  }
  const traces = [];
  for (const [index, groups] of [...stations.values()].entries()) {
    for (const [kind, values] of Object.entries(groups)) {
      if (!values.length) continue;
      const color = palette[index % palette.length];
      const censor = kind === 'limits';
      const span = values.map(point => Date.parse(point.last) - Date.parse(point.first));
      traces.push({
        type: 'scatter', mode: 'markers', name: safe(values[0].row.site_name),
        x: values.map(point => point.first), y: values.map(point => point.number),
        marker: {color, symbol: censor ? 'triangle-down-open' : 'circle', size: censor ? 9 : 7, opacity: .85, line: {width: censor ? 1.3 : 0}},
        error_x: {type: 'data', symmetric: false, array: span, arrayminus: span.map(() => 0), visible: span.some(Number), width: 0, color, thickness: .8},
        customdata: values.map(({row, first, last}) => [safe(row.site_name), safe(windowLabel([first, last])), safe(row.result_as_reported), safe(row.unit_as_reported || row.unit_normalized), safe(row.evidence_status), censor && standard.test(row.reporting_limit) ? 'Reporting limit' : 'Reported result']),
        hovertemplate: '%{customdata[0]}<br>%{customdata[1]}<br>%{customdata[5]} %{customdata[2]} %{customdata[3]}<br>%{customdata[4]}<extra></extra>',
      });
    }
  }
  return traces;
}

function startWater(rows, release) {
  const fields = Object.fromEntries(['country', 'matrix', 'river', 'site', 'parameter', 'unit', 'from', 'to'].map(key => [key, byId(`water-${key}`)]));
  options(fields.country, countryOptions, {all: 'All countries', preferred: 'TH'});
  const show = records('water', [
    ['Station', row => row.site_name], ['Sampling date or window', row => windowLabel(dateWindow(row, 'sample_date', 'sampling_start_date', 'sampling_end_date'))],
    ['Reported result', row => `${row.result_as_reported} ${row.unit_as_reported || row.unit_normalized}`.trim()],
    ['Reporting limit', row => row.reporting_limit], ['Verification', row => row.evidence_status], ['Source and locator', evidenceLink],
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
    const selected = invalid ? [] : analyte.filter(row => row.unit_normalized === fields.unit.value && dateMatches(dateWindow(row, 'sample_date', 'sampling_start_date', 'sampling_end_date'), lower, upper));
    const traces = waterGraph(selected);
    const points = traces.reduce((sum, trace) => sum + trace.x.length, 0);
    const units = fields.unit.value;
    const parameter = parameterLabel(fields.parameter.value);
    const measure = parameter ? `${parameter}${units ? ` (${units === '1' ? 'unitless' : units})` : ''}` : 'Station measurements';
    byId('water-count').textContent = `${measure} · ${count(points)} plotted of ${count(selected.length)} records · Dataset v${release.version}`;
    plot('water', traces, {yaxis: {title: {text: measure}, gridcolor: '#eee9ec', automargin: true}}, invalid ? 'Choose an end date on or after the start date.' : location.length ? 'No dated measurements with plottable values match the selection.' : `No public station measurements are available for ${countries[fields.country.value] || 'this location'}. See Data Sources for coverage.`);
    show(selected);
  }
  byId('water-filters').addEventListener('change', draw);
  byId('water-reset').addEventListener('click', () => {
    for (const item of Object.values(fields)) item.value = '';
    fields.country.value = 'TH'; draw();
  });
  draw();
}

function startFish(rows, release) {
  const country = byId('fish-country'), status = byId('fish-status');
  const from = byId('fish-from'), to = byId('fish-to');
  options(country, countryOptions, {all: 'All countries'});
  options(status, values(rows, 'evidence_status', value => value), {all: 'All evidence statuses'});
  const show = records('fish', [
    ['Event ID', row => row.event_id], ['Location', row => `${countryLabel(row.location_country_code)} · ${row.site_name || 'Reach unspecified'}`],
    ['Observation date or window', row => windowLabel(dateWindow(row, 'observation_date', 'observation_start_date', 'observation_end_date'))],
    ['Observation type', row => label(row.event_type)], ['Evidence status', row => row.evidence_status], ['Source and locator', evidenceLink],
  ], release.version, 'fish-observations');
  function draw() {
    const lower = from.value, upper = to.value;
    const invalid = lower && upper && lower > upper;
    const selected = invalid ? [] : rows.filter(row => (!country.value || row.location_country_code === country.value) && (!status.value || row.evidence_status === status.value) && dateMatches(dateWindow(row, 'observation_date', 'observation_start_date', 'observation_end_date'), lower, upper));
    const groups = new Map();
    for (const row of selected) {
      const [first, last] = dateWindow(row, 'observation_date', 'observation_start_date', 'observation_end_date');
      if (!first && !last) continue;
      if (!groups.has(row.evidence_status)) groups.set(row.evidence_status, []);
      groups.get(row.evidence_status).push({row, first, last});
    }
    const traces = [...groups.entries()].map(([statusName, items]) => ({
      type: 'scatter', mode: 'markers', name: statusName, x: items.map(({first, last}) => first || last),
      y: items.map(({row}) => countryLabel(row.location_country_code)),
      marker: {color: eventColors[statusName] || palette[0], size: 10, symbol: items.map(({first, last}) => !first || !last ? 'diamond-open' : 'circle')},
      error_x: {type: 'data', symmetric: false, array: items.map(({first, last}) => first && last ? Date.parse(last) - Date.parse(first) : 0), arrayminus: items.map(() => 0), width: 0, thickness: 1},
      customdata: items.map(({row, first, last}) => [safe(row.event_id), safe(row.site_name), safe(windowLabel([first, last])), safe(label(row.event_type))]),
      hovertemplate: '%{customdata[0]}<br>%{customdata[1]}<br>%{customdata[2]}<br>%{customdata[3]}<extra>%{fullData.name}</extra>',
    }));
    const points = traces.reduce((sum, trace) => sum + trace.x.length, 0);
    byId('fish-count').textContent = `${count(selected.length)} distinct event records · ${count(points)} plotted · Open diamonds mark single date bounds · Dataset v${release.version}`;
    plot('fish', traces, {showlegend: true, legend: {orientation: 'h', y: -0.24}, margin: {l: 85, r: 25, t: 25, b: 88}, yaxis: {type: 'category', gridcolor: '#eee9ec', automargin: true}}, invalid ? 'Choose an end date on or after the start date.' : 'No fish event dates match the selection. Reports without dates remain available in the source records.');
    show(selected);
  }
  byId('fish-filters').addEventListener('change', draw);
  byId('fish-reset').addEventListener('click', () => { country.value = status.value = from.value = to.value = ''; draw(); });
  draw();
}

function startNews(rows, release) {
  const country = byId('news-country'), mode = byId('news-mode');
  options(country, countryOptions, {all: 'All countries'});
  const show = records('news', [
    ['Article', row => link(row.source_url, row.headline || row.article_id)], ['Publisher', row => row.outlet],
    ['Published', row => row.publication_date], ['Location covered', row => countryLabel(row.event_country)],
    ['Mention ID', row => row.mention_id], ['Linked fish event ID', row => row.linked_fish_observation_id],
  ], release.version, 'news-mentions');
  function draw() {
    const selected = rows.filter(row => !country.value || row.event_country.split('|').includes(country.value));
    const dates = new Map();
    const articles = new Set(selected.map(row => row.article_id));
    for (const row of selected) {
      if (!iso.test(row.publication_date)) continue;
      const month = `${row.publication_date.slice(0, 7)}-01`;
      if (!dates.has(month)) dates.set(month, new Set());
      dates.get(month).add(mode.value === 'articles' ? row.article_id : row.mention_id);
    }
    const months = [...dates.keys()].sort();
    const numbers = months.map(month => dates.get(month).size);
    const measure = mode.value === 'articles' ? 'Distinct articles' : 'Mentions';
    const total = numbers.reduce((sum, value) => sum + value, 0);
    byId('news-count').textContent = `${count(articles.size)} distinct articles · ${count(selected.length)} mentions · ${count(total)} ${measure.toLowerCase()} plotted by publication month · Dataset v${release.version}`;
    plot('news', months.length ? [{type: 'bar', x: months, y: numbers, marker: {color: palette[0]},
      hovertemplate: `%{x|%B %Y}<br>%{y} ${measure.toLowerCase()}<extra></extra>`}] : [], {
      xaxis: {type: 'date', title: {text: 'Publication month'}, gridcolor: '#eee9ec'},
      yaxis: {title: {text: measure}, rangemode: 'tozero', dtick: 1, gridcolor: '#eee9ec'},
    }, 'No dated news citations match the selection.');
    show(selected);
  }
  byId('news-filters').addEventListener('change', draw);
  draw();
}

function showFailure(section) {
  byId(`${section}-count`).textContent = 'The public data could not load.';
  const empty = byId(`${section}-empty`);
  empty.hidden = false;
  empty.textContent = 'Reload the page or open the complete public CSV to inspect the source records.';
}

try {
  const release = await releaseInfo();
  showCoverage(release);
  const starters = {water: startWater, fish: startFish, news: startNews};
  await Promise.all(Object.entries(starters).map(async ([section, start]) => {
    try { start(await recordsFor(release, section), release); }
    catch (error) { console.error(error); showFailure(section); }
  }));
} catch (error) {
  console.error(error);
  byId('coverage').textContent = 'Public coverage could not load.';
  for (const section of ['water', 'fish', 'news']) showFailure(section);
}
