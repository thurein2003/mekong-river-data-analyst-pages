import {byId, count, countries, element, fetchFile, link, options, parseCSV, recordsFor, releaseInfo} from './common.js';
import './staff-notes.js';
import {dateMatches, evidenceLink, isLimit, isQuantified, materials, parameterLabel, plot, records, referenceFor, safe, showFailure, startFish, values, waterWindow, windowLabel} from './charts.js';
import {t} from './language.js';

const rowFields = [
  ['Station', row => row.site_name], ['Sampling date or window', row => windowLabel(waterWindow(row))],
  ['Reported result', row => `${row.result_as_reported} ${row.unit_as_reported}`.trim()],
  ['Evidence status', row => t(row.evidence_status)], ['Source and locator', evidenceLink],
];
const plotColor = '#236780';
const numberAxis = title => ({type: 'linear', tickformat: '.3~g', title: {text: title}});
const unitLabel = value => value === '1' ? t('unitless') : value;
const sampleKey = row => [row.source_id, row.site_id, row.sample_id, row.matrix, row.record_grain].join('\x1f');
const result = row => safe(`${row.result_as_reported} ${row.unit_as_reported}`.trim());

function optionPairs(rows) {
  return [...new Set(rows.map(row => `${row.analyte_normalized}|${row.unit_normalized}`))]
    .map(key => { const [analyte, unit] = key.split('|'); return [key, `${parameterLabel(analyte)} (${unitLabel(unit)})`]; })
    .sort((a, b) => a[1].localeCompare(b[1]));
}

// Keep ambiguous sample IDs out of pair comparisons. Every accepted key has one row per parameter and unit.
function candidates(rows) {
  const index = new Map();
  for (const row of rows) {
    if (!(row.sample_id && row.source_id && row.site_id && row.record_grain)) continue;
    const key = sampleKey(row);
    index.set(key, index.has(key) ? null : row);
  }
  return index;
}

function benchmark(id, rows, parameter, matrix, unit) {
  const note = byId(`${id}-reference`);
  const ref = referenceFor(rows, parameter, matrix, unit);
  note.replaceChildren();
  if (!ref) return [];
  note.append(element('span', `${t(ref.text)} · ${ref.value} ${unit} · `), link(ref.url, t('Published standard')));
  return [{type: 'line', xref: 'paper', x0: 0, x1: 1, y0: ref.value, y1: ref.value, line: {color: '#B91C1C', width: 1.6, dash: 'dash'}}];
}

function startWaterResearch(water, release) {
  const controls = Object.fromEntries(['country', 'river', 'from', 'to', 'parameter', 'matrix', 'unit', 'x'].map(key => [key, byId(`research-${key}`)]));
  options(controls.country, Object.entries(countries), {all: 'All countries', preferred: 'TH'});
  const showScatter = records('relationship', [
    ['Station', row => row.site_name], ['Sampling date or window', row => windowLabel(waterWindow(row))],
    ['Horizontal result', row => `${row.x_result_as_reported} ${row.x_unit_as_reported}`],
    ['Vertical result', row => `${row.result_as_reported} ${row.unit_as_reported}`],
    ['Source and locator', row => {
      const cell = evidenceLink(row);
      cell.append(element('span', `${t('Horizontal result')} · ${row.x_source_locator}`, 'subline'));
      return cell;
    }],
  ], release.version, 'matched-water-measurements');
  const showBox = records('distribution', rowFields, release.version, 'water-distributions');
  const showHeat = records('heatmap', rowFields, release.version, 'monitoring-coverage');
  let previousCountry = controls.country.value;

  function draw() {
    const country = controls.country.value;
    const changed = previousCountry !== country;
    previousCountry = country;
    const lower = controls.from.value, upper = controls.to.value;
    const invalidDates = lower && upper && lower > upper;
    const location = water.filter(row => !country || row.location_country_code === country);
    options(controls.river, values(location, 'river_name', value => value), {all: 'All waterways'});
    const river = location.filter(row => !controls.river.value || row.river_name === controls.river.value);
    options(controls.matrix, values(river, 'matrix', value => materials[value] || value), {all: null, preferred: 'surface_water'});
    const pool = river.filter(row => row.matrix === controls.matrix.value);
    if (changed) controls.parameter.value = controls.x.value = '';
    options(controls.parameter, values(pool, 'analyte_normalized', parameterLabel), {all: null, preferred: country === 'LA' ? 'dissolved_oxygen' : 'arsenic'});
    const yRows = pool.filter(row => row.analyte_normalized === controls.parameter.value);
    options(controls.unit, values(yRows, 'unit_normalized', value => unitLabel(value)), {all: null});
    const used = `${controls.parameter.value}|${controls.unit.value}`;
    const pairPool = pool.filter(row => `${row.analyte_normalized}|${row.unit_normalized}` !== used);
    options(controls.x, optionPairs(pairPool), {all: null, preferred: country === 'LA' ? 'water_temperature|°C' : 'turbidity|NTU'});
    const [xAnalyte, xUnit] = controls.x.value.split('|');
    const dates = row => !invalidDates && dateMatches(waterWindow(row), lower, upper);
    const selected = yRows.filter(row => row.unit_normalized === controls.unit.value && dates(row));
    const xIndex = candidates(pairPool.filter(row => row.analyte_normalized === xAnalyte && row.unit_normalized === xUnit && dates(row)));
    const pairs = [...candidates(selected)].filter(([key, row]) => row && xIndex.get(key)).map(([key, row]) => ({x: xIndex.get(key), y: row}));
    const quantified = pairs.filter(({x, y}) => isQuantified(x) && isQuantified(y));
    const measure = controls.parameter.value ? `${parameterLabel(controls.parameter.value)} (${unitLabel(controls.unit.value)})` : t('Measurements');
    const xMeasure = xAnalyte ? `${parameterLabel(xAnalyte)} (${unitLabel(xUnit)})` : t('Measurements');
    const pack = `v${release.version}`;
    byId('relationship-count').textContent = `${count(quantified.length)} ${t('quantified pairs')} · ${count(pairs.length - quantified.length)} ${t('pairs excluded')} · ${pack}`;
    plot('relationship', quantified.length ? [{
      type: 'scatter', mode: 'markers',
      x: quantified.map(({x}) => Number(x.value_numeric)), y: quantified.map(({y}) => Number(y.value_numeric)),
      marker: {size: 7, opacity: .65, color: plotColor},
      customdata: quantified.map(({x, y}) => [safe(y.site_name), safe(windowLabel(waterWindow(y))), result(x), result(y)]),
      hovertemplate: '%{customdata[0]}<br>%{customdata[1]}<br>%{customdata[2]} · %{customdata[3]}<extra></extra>',
    }] : [], {xaxis: numberAxis(xMeasure), yaxis: numberAxis(measure), shapes: benchmark('relationship', quantified.map(pair => pair.y), controls.parameter.value, controls.matrix.value, controls.unit.value)});
    showScatter(pairs.map(({x, y}) => ({
      ...y, x_release_record_id: x.release_record_id, x_analyte: x.analyte_normalized,
      x_result_as_reported: x.result_as_reported, x_qualifier: x.qualifier, x_reporting_limit: x.reporting_limit,
      x_unit_as_reported: x.unit_as_reported, x_source_url: x.source_url, x_source_locator: x.source_locator,
    })));

    const numeric = selected.filter(isQuantified);
    const limits = selected.filter(isLimit).length;
    const rivers = new Map();
    for (const row of numeric) {
      const name = row.river_name || t('River unspecified');
      if (!rivers.has(name)) rivers.set(name, []);
      rivers.get(name).push(row);
    }
    const boxes = [...rivers].map(([name, rows]) => ({
      type: 'box', name: safe(name), y: rows.map(row => Number(row.value_numeric)),
      boxpoints: false, quartilemethod: 'linear', marker: {color: plotColor}, fillcolor: '#D9EAF1',
      line: {color: plotColor}, hoverinfo: 'y+name',
    }));
    byId('distribution-count').textContent = `${count(numeric.length)} ${t('quantified records')} · ${count(limits)} ${t('below reporting limit')} · ${count(selected.length - numeric.length - limits)} ${t('other unplotted records')} · ${pack}`;
    plot('distribution', boxes, {
      xaxis: {type: 'category', title: {text: t('River or catchment')}, tickformat: ''},
      yaxis: numberAxis(measure), shapes: benchmark('distribution', selected, controls.parameter.value, controls.matrix.value, controls.unit.value),
    });
    showBox(selected);

    const heatRows = selected.filter(row => waterWindow(row)[0]);
    const years = [...new Set(heatRows.map(row => waterWindow(row)[0].slice(0, 4)))].sort();
    const stationIndex = new Map(heatRows.map(row => [row.site_id || row.site_name, row]));
    const stations = [...stationIndex].sort((a, b) => a[1].site_name.localeCompare(b[1].site_name));
    const keys = stations.map(([key]) => key);
    const ticks = stations.map(([key, row]) => {
      const code = row.site_id ? key.split('-').at(-1).toUpperCase() : row.site_name.slice(0, 13);
      return `${row.location_country_code} ${code}`;
    });
    const frequency = new Map();
    for (const row of heatRows) {
      const key = `${row.site_id || row.site_name}|${waterWindow(row)[0].slice(0, 4)}`;
      frequency.set(key, (frequency.get(key) || 0) + 1);
    }
    byId('heatmap-count').textContent = `${count(heatRows.length)} ${t('dated records')} · ${count(stations.length)} ${t('stations')} · ${pack}`;
    plot('heatmap', years.length ? [{
      type: 'heatmap', x: years, y: keys,
      z: keys.map(key => years.map(year => frequency.get(`${key}|${year}`) || 0)),
      customdata: stations.map(([, row]) => years.map(() => safe(row.site_name))),
      colorscale: [[0, '#F8FAFC'], [.22, '#BDDCEA'], [1, '#175676']], xgap: 2, ygap: 2, zmin: 0,
      colorbar: {title: {text: t('Records'), side: 'right'}, orientation: 'h', y: -.13, yanchor: 'top', len: .72, thickness: 12},
      hovertemplate: '%{customdata}<br>%{x} · %{z}<extra></extra>',
    }] : [], {
      height: Math.min(850, Math.max(360, stations.length * 18 + 145)),
      xaxis: {type: 'category', tickformat: '', title: {text: t('Year')}},
      yaxis: {type: 'category', autorange: 'reversed', tickvals: keys, ticktext: ticks, title: {text: t('Station')}},
      margin: {l: 50, r: 16, t: 16, b: 104},
    });
    showHeat(heatRows);
  }

  byId('research-filters').addEventListener('change', draw);
  byId('research-filters').addEventListener('submit', event => event.preventDefault());
  document.addEventListener('mekong-language', () => {
    options(controls.country, Object.entries(countries), {all: 'All countries'});
    draw();
  });
  draw();
}

function startCategories(fish, notes, release) {
  const events = new Map(fish.map(row => [row.event_id, row]));
  const indexed = notes.filter(row => events.has(row.event_id)).map(row => ({
    ...row, country: events.get(row.event_id).location_country_code,
    observation_date: events.get(row.event_id).observation_date,
    evidence_status: events.get(row.event_id).evidence_status, dataset_version: release.version,
  }));
  const select = byId('categories-mode');
  function labels() { options(select, ['Visible signs', 'Reported fish names'].map(value => [value, value]), {all: null}); }
  labels();
  const show = records('categories', [
    ['Event ID', row => row.event_id], ['Category', row => t(row.category_label)], ['Date', row => row.observation_date],
    ['Evidence status', row => t(row.evidence_status)], ['Original source', row => link(row.original_source_url, row.locator)],
  ], release.version, 'reported-fish-categories');
  function draw() {
    const chosen = indexed.filter(row => row.category === select.value);
    const labels = new Map();
    for (const row of chosen) {
      if (!labels.has(row.category_label)) labels.set(row.category_label, new Set());
      labels.get(row.category_label).add(row.event_id);
    }
    const bars = [...labels.entries()].sort((a, b) => a[1].size - b[1].size || a[0].localeCompare(b[0]));
    const eventsShown = new Set(chosen.map(row => row.event_id)).size;
    byId('categories-count').textContent = `${count(eventsShown)} ${t('distinct event records')} · ${count(chosen.length)} ${t('category assignments')} · v${release.version}`;
    plot('categories', bars.length ? [{
      type: 'bar', orientation: 'h', x: bars.map(([, events]) => events.size), y: bars.map(([value]) => safe(t(value))),
      marker: {color: '#B91C1C'}, hovertemplate: '%{y}<br>%{x}<extra></extra>',
    }] : [], {height: 305, xaxis: {type: 'linear', title: {text: t('Distinct events')}, tickformat: '~d', dtick: 1, rangemode: 'tozero'}, yaxis: {type: 'category'}});
    show(chosen);
  }
  select.addEventListener('change', draw);
  document.addEventListener('mekong-language', () => {labels(); draw();});
  draw();
}

try {
  const release = await releaseInfo();
  await Promise.all([
    recordsFor(release, 'water').then(water => startWaterResearch(water, release)).catch(error => {
      console.error(error);
      for (const id of ['relationship', 'distribution', 'heatmap']) showFailure(id);
    }),
    recordsFor(release, 'fish').then(async fish => {
      startFish(fish, release);
      try {
        const response = await fetchFile('data/fish-categories.csv');
        startCategories(fish, parseCSV(await response.text()), release);
      } catch (error) {
        console.error(error);
        showFailure('categories');
      }
    }).catch(error => {console.error(error); showFailure('fish'); showFailure('categories');}),
  ]);
} catch (error) {
  console.error(error);
  for (const id of ['relationship', 'distribution', 'heatmap', 'fish', 'categories']) showFailure(id);
}
