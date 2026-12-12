import {byId, countries, count, element, fetchFile, link, options, parseCSV, recordsFor, releaseInfo} from './common.js';
import {
  dateMatches, evidenceLink, isLimit, isNumber, isQuantified, iso, materials, parameterLabel, plot, records,
  referenceFor, safe, stationSeries, values, waterWindow, windowLabel,
} from './charts.js';
import {t} from './language.js';
import {atlasKinds, locationName} from './atlas-visual.js';
import {mapLink, stationID} from './atlas-data.js';

const views = ['trends', 'by-station', 'by-river', 'by-country', 'exceedances', 'updown', 'paired', 'rain', 'discharge', 'hydrology', 'events', 'coverage'];
const activityViews = ['mine-country', 'mine-type', 'industry-type', 'barriers', 'incidents', 'aquaculture'];
const focus = new Set(['station', 'mine', 'industry', 'dam', 'reservoir', 'incident', 'dredging', 'waste', 'evidence', 'aquaculture', 'infrastructure']);
const display = code => t(countries[code] || code);
const label = (prefix, key) => t(prefix + key);
const measureKey = row => row.analyte_normalized + '|' + row.unit_normalized;
const measureLabel = key => {
  const [parameter, unit] = key.split('|');
  return parameter ? parameterLabel(parameter) + ' (' + (unit === '1' ? t('unitless') : unit) + ')' : '';
};
const plotted = trace => ['markers', 'lines+markers'].includes(trace.mode);
const dateText = row => windowLabel(waterWindow(row));
const reported = row => [row.result_as_reported, row.unit_as_reported].filter(Boolean).join(' ');
const rowsWithDates = rows => rows.filter(row => iso.test(waterWindow(row)[0] || ''));
const publicCSV = async name => parseCSV(await (await fetchFile('data/' + name + '.csv')).text());
const bins = rows => rows.reduce((values, key) => values.set(key, (values.get(key) || 0) + 1), new Map());
const isStation = row => row?.kind === 'station';

function bar(entries, axis) {
  return entries.length ? [{
    type: 'bar', orientation: axis === 'x' ? 'h' : 'v',
    x: entries.map(entry => axis === 'x' ? entry[1] : safe(entry[0])),
    y: entries.map(entry => axis === 'x' ? safe(entry[0]) : entry[1]),
    marker: {color: '#236780'},
    hovertemplate: '%{x}<br>%{y}<extra></extra>',
  }] : [];
}

function loadPlotly() {
  if (window.Plotly) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = element('script');
    script.src = 'assets/plotly-cartesian-3.4.0.min.js';
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

function geographic(row, selection, riverKey) {
  const country = selection.country || (selection.selected?.kind === 'country' ? selection.selected.country : '');
  const river = selection.river || (selection.selected?.kind === 'river' ? riverKey(selection.selected.name) : '');
  return (!country || (row.countries || [row.country]).includes(country)) && (!river || riverKey(row.river) === river);
}

function hydrologicScope(selection, sites, view) {
  const target = selection.selected;
  const linked = selection.routes.map(route => ({...route, row: sites.get(route.id)})).filter(route => isStation(route.row));
  const directions = new Map(linked.map(route => [stationID(route.row), route.direction]));
  const allowed = new Set(directions.keys());
  if (isStation(target)) {
    allowed.add(stationID(target));
    if (view !== 'updown') return {allowed: new Set([stationID(target)]), directions};
  }
  if (focus.has(target?.kind)) return {allowed, directions};
  return {allowed: null, directions};
}

function uniqueIndex(rows, key) {
  const index = new Map();
  for (const row of rows) {
    const id = key(row);
    if (!id) continue;
    index.set(id, index.has(id) ? null : row);
  }
  return index;
}

function matchesForPaired(selected, pool) {
  const key = row => row.sample_id && row.site_id && row.record_grain &&
    [row.source_id, row.site_id, row.sample_id, row.matrix, row.record_grain].join('|');
  const x = uniqueIndex(pool, key);
  return [...uniqueIndex(selected, key)].filter(([id, row]) => row && x.get(id))
    .map(([id, y]) => ({x: x.get(id), y}));
}

function pairRows(pairs) {
  return pairs.map(({x, y}) => ({
    ...y, x_record_id: x.release_record_id, x_parameter: x.analyte_normalized,
    x_result: x.result_as_reported, x_unit: x.unit_as_reported, x_date: x.sample_date,
    x_source_url: x.source_url, x_source_locator: x.source_locator,
  }));
}

function plotPairs(matches) {
  return matches.length ? [{
    type: 'scatter', mode: 'markers',
    x: matches.map(row => Number(row.x.value_numeric)), y: matches.map(row => Number(row.y.value_numeric)),
    marker: {size: 7, opacity: .67, color: '#236780'},
    customdata: matches.map(row => [safe(row.y.site_name), safe(dateText(row.y)), safe(reported(row.x)), safe(reported(row.y))]),
    hovertemplate: '%{customdata[0]}<br>%{customdata[1]}<br>%{customdata[2]} · %{customdata[3]}<extra></extra>',
  }] : [];
}

function applicableReference(rows, parameter, matrix, unit) {
  let ref = referenceFor(rows, parameter, matrix, unit);
  if (!ref && rows.length && rows.every(row => row.location_country_code === 'TH' && ['office9-nov-2026', 'zenodo-pcd'].includes(row.source_id)) &&
      parameter === 'arsenic' && matrix === 'surface_water' && unit === 'mg/L') {
    ref = {value: 0.010, text: 'Thai PCD surface water classes 2–4 reference', url: 'https://epo09.pcd.go.th/th/news/detail/194560'};
  }
  return ref;
}

function reference(rows, parameter, matrix, unit) {
  const note = byId('wq-reference');
  const ref = applicableReference(rows, parameter, matrix, unit);
  note.replaceChildren();
  note.hidden = !ref;
  if (!ref) return [];
  note.append(element('span', t(ref.text) + ' · ' + ref.value.toFixed(ref.value === .01 ? 3 : 2) + ' ' + unit + ' · '),
    link(ref.url, t('Published standard')));
  return [{type: 'line', xref: 'paper', x0: 0, x1: 1, y0: ref.value, y1: ref.value, line: {color: '#B91C1C', width: 1.5, dash: 'dash'}}];
}

function toggleFullscreen() {
  const panel = byId('wq-chart-panel'), button = byId('wq-fullscreen');
  const active = () => document.fullscreenElement === panel || panel.classList.contains('wq-expanded');
  function sync() {
    button.textContent = t(active() ? 'Exit fullscreen' : 'Fullscreen');
    button.setAttribute('aria-pressed', String(active()));
    const chart = byId('wq-plot');
    if (!chart.hidden && window.Plotly) {
      const height = active() ? Math.max(320, panel.clientHeight - 235) : chart.dataset.normalHeight;
      if (height) Plotly.relayout(chart, {height: Number(height)}).catch(() => {});
    }
  }
  button.addEventListener('click', async () => {
    if (document.fullscreenElement === panel) await document.exitFullscreen();
    else if (active()) panel.classList.remove('wq-expanded');
    else {
      try { await panel.requestFullscreen(); }
      catch { panel.classList.add('wq-expanded'); }
    }
    requestAnimationFrame(sync);
  });
  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !panel.classList.contains('wq-expanded')) return;
    panel.classList.remove('wq-expanded');
    sync();
    button.focus();
  });
  document.addEventListener('mekong-language', sync);
  return active;
}

function installDashboard({release, water, hydro, atlasRows, atlasVersion, scope, onScope, clear, riverKey, extensionVersion, initial}) {
  const control = Object.fromEntries(['view', 'matrix', 'measure', 'x', 'from', 'to'].map(key => [key, byId('wq-' + key)]));
  const activityView = byId('activity-view'), sites = new Map(atlasRows.map(row => [row.id, row]));
  const stations = new Map(atlasRows.filter(isStation).map(row => [stationID(row), row]));
  let preferred = initial;
  const dated = bounds => row => dateMatches(waterWindow(row), bounds.from, bounds.to);
  const versionText = () => 'v' + release.version + (extensionVersion ? ' · ' + t('wq-extension') + ' v' + extensionVersion : '');
  const atlasText = () => [atlasVersion && 'Atlas v' + atlasVersion, extensionVersion && t('wq-extension') + ' v' + extensionVersion]
    .filter(Boolean).join(' · ');
  const fullscreen = toggleFullscreen();
  let damSeries, loadingDam = false;
  const sourceGrid = records('wq', [
    ['Station', row => {
      const station = stations.get(row.site_id) || sites.get(row.site_id);
      if (!station) return row.site_name;
      const cell = element('div', row.site_name);
      const map = element('a', t('view-on-map'), 'subline');
      map.href = mapLink(station.id);
      cell.append(map);
      return cell;
    }],
    ['Sampling date or window', dateText],
    ['Reported result', reported],
    ['Reporting limit', row => row.reporting_limit],
    ['wq-threshold', row => row.reference_value == null ? '' : link(row.reference_url, row.reference_value + ' ' + row.unit_normalized)],
    ['Evidence status', row => [row.evidence_status, row.route_direction && t('atlas-' + row.route_direction)].filter(Boolean).join(' · ')],
    ['wq-horizontal', row => {
      if (!row.x_source_url) return '';
      const item = element('div', [row.x_result, row.x_unit].filter(Boolean).join(' '));
      item.append(element('span', row.x_date || '', 'subline'), link(row.x_source_url, row.x_source_locator || t('Original source')));
      return item;
    }],
    ['Source and locator', evidenceLink],
  ], release.version, 'water-quality-records');
  const activityGrid = records('activity', [
    ['Location', row => row.name], ['Country', row => row.country],
    ['atlas-category', row => t(atlasKinds[row.category] || row.category)],
    ['atlas-subtype', row => row.subtype], ['Sampling or observation date', row => row.reported_date],
    ['Evidence status', row => t(row.evidence_status)],
    ['Source and locator', row => link(row.source_url, row.source_locator || t('Original source'))],
  ], atlasVersion || 'unavailable', 'environmental-activities');

  function hydrologyRows(selection) {
    const target = selection.selected;
    const linkedReservoir = target?.properties?.linked_reservoir_id;
    const siteKeys = target ? [linkedReservoir || target.id] : Object.keys(damSeries?.sites || {});
    const permitted = target ? new Set([stationID(target), linkedReservoir].filter(Boolean)) : null;
    const direct = hydro.filter(row => (!permitted || permitted.has(row.paired_site_id || row.site_id)) && geographic({
      country: row.location_country_code, river: row.river_name,
    }, selection, riverKey));
    const reservoir = siteKeys.flatMap(id => {
      const row = sites.get(id) || target;
      if (!row || (!target && !geographic(row, selection, riverKey))) return [];
      return (damSeries?.sites[id] || []).filter(group => group.parameter === 'reservoir_water_level').flatMap(group =>
        group.records.map(record => ({
          release_record_id: record.record_id, site_id: id, site_name: row.name, location_country_code: row.country,
          sample_date: record.start_date, sampling_start_date: record.start_date, sampling_end_date: record.end_date,
          analyte_normalized: group.parameter, matrix: group.matrix, unit_normalized: group.unit,
          value_numeric: record.plot_value, result_as_reported: record.original_result, unit_as_reported: record.original_unit,
          qualifier: record.qualifier, dataset_version: record.dataset_version, source_url: record.source_url,
          source_locator: record.source_locator, evidence_status: record.evidence_status, vertical_datum: group.vertical_datum,
        })));
    });
    return [...direct, ...reservoir];
  }

  function ensureDamSeries() {
    if (loadingDam || damSeries) return;
    loadingDam = true;
    fetchFile('data/atlas-series.json').then(response => response.json()).then(value => {damSeries = value;})
      .catch(() => {damSeries = {sites: {}};}).finally(() => {loadingDam = false; drawWater();});
  }

  function drawWater() {
    const selected = scope();
    const view = control.view.value;
    const mode = hydrologicScope(selected, sites, view);
    const hydrology = view === 'hydrology';
    const siteScoped = water.filter(row => mode.allowed ? mode.allowed.has(row.site_id) : geographic({
      country: row.location_country_code, river: row.river_name,
    }, selected, riverKey));
    if (hydrology && (!selected.selected || ['dam', 'reservoir'].includes(selected.selected.kind))) ensureDamSeries();
    const waterMatrices = values(siteScoped, 'matrix', value => materials[value] || value);
    options(control.matrix, waterMatrices, {all: null, preferred: preferred?.matrix || 'surface_water'});
    const pairedParameter = view === 'rain' ? 'rainfall' : view === 'discharge' ? 'river_discharge' : '';
    const companionSites = pairedParameter ? new Set(hydro.filter(row => row.analyte_normalized === pairedParameter)
      .map(row => row.paired_site_id || row.site_id)) : null;
    const pool = hydrology ? hydrologyRows(selected) : siteScoped.filter(row =>
      row.matrix === control.matrix.value && (!companionSites || companionSites.has(row.site_id)));
    const choices = [...new Set(pool.map(measureKey))].map(key => [key, measureLabel(key)]).sort((a, b) => a[1].localeCompare(b[1]));
    if (!choices.some(([key]) => key === control.measure.value)) control.measure.value = '';
    options(control.measure, choices, {all: null, preferred: preferred?.measure ||
      (hydrology ? 'reservoir_water_level|m' : view === 'rain' ? 'turbidity|NTU' : 'arsenic|mg/L')});
    options(control.x, choices.filter(([key]) => key !== control.measure.value), {all: null,
      preferred: 'turbidity|NTU'});
    byId('wq-matrix-control').hidden = hydrology;
    byId('wq-x-control').hidden = view !== 'paired';
    const from = control.from.value, to = control.to.value;
    const correctDates = !from || !to || from <= to;
    const bounds = {from, to};
    let sourceRows = correctDates ? pool.filter(row => measureKey(row) === control.measure.value && dated(bounds)(row)) : [];
    const [param, unit] = control.measure.value.split('|');
    const axis = measureLabel(control.measure.value);
    const targeted = selected.selected;
    const title = label('wq-', view);
    const note = byId('wq-reference');
    note.hidden = true;
    note.replaceChildren();
    const layout = {
      height: 390, margin: {t: 14, r: 22, b: 60, l: 65},
      yaxis: {title: {text: axis}}, xaxis: {title: {text: t('Sampling date or window')}},
    };
    let traces = [], pointCount = 0;
    let message = mode.allowed && !mode.allowed.size ? 'wq-no-connection' : 'wq-no-water';
    let method = 'wq-trends-method';

    if (['trends', 'updown', 'hydrology'].includes(view)) {
      method = hydrology ? 'wq-hydro-method' : view === 'updown' ? 'wq-linked-method' : method;
      if (view === 'updown') {
        if (!mode.directions.size) sourceRows = [];
        message = 'wq-no-connection';
        sourceRows = sourceRows.map(row => ({...row, route_direction: mode.directions.get(row.site_id) || ''}));
        const groups = [
          ['upstream', '#246985'], ['', '#30394a'], ['downstream', '#B91C1C'],
        ];
        traces = groups.flatMap(([direction, color]) => stationSeries(sourceRows.filter(row => row.route_direction === direction))
          .map((trace, index) => ({
            ...trace, name: direction ? t('atlas-' + direction) : t('wq-selected-site'),
            legendgroup: direction || 'selected', showlegend: index === 0,
            ...(trace.marker ? {marker: {...trace.marker, color}} : {line: {...trace.line, color}}),
          })));
      } else {
        traces = stationSeries(sourceRows);
        if (hydrology) message = loadingDam ? 'wq-loading' : 'wq-no-hydrology';
      }
      pointCount = traces.filter(plotted).reduce((sum, trace) => sum + trace.x.length, 0);
      if (traces.filter(trace => trace.showlegend).length > 1) {
        layout.showlegend = true;
        layout.legend = {orientation: 'h', y: -.22};
        layout.margin.b = 100;
      }
      if (!hydrology) layout.shapes = reference(sourceRows, param, control.matrix.value, unit);
      else if (sourceRows.some(row => row.vertical_datum)) {
        note.hidden = false;
        note.textContent = [...new Set(sourceRows.map(row => row.vertical_datum).filter(Boolean))].join(' · ');
      }
    } else if (['by-station', 'by-river', 'by-country'].includes(view)) {
      method = 'wq-distribution-method';
      const groups = new Map();
      for (const row of sourceRows.filter(isQuantified)) {
        const key = view === 'by-station' ? row.site_id : view === 'by-river' ? row.river_name || t('River unspecified') : row.location_country_code;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      traces = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([name, rows]) => ({
        type: 'box', name: safe(view === 'by-station' ? locationName(stations.get(name) || {name: rows[0].site_name}) :
          view === 'by-country' ? display(name) : name),
        y: rows.map(row => Number(row.value_numeric)), boxpoints: rows.length < 5 ? 'all' : false,
        marker: {color: '#236780'}, quartilemethod: 'linear',
      }));
      pointCount = traces.reduce((sum, trace) => sum + trace.y.length, 0);
      layout.xaxis = {type: 'category', tickformat: '', title: {text: t(view === 'by-station' ? 'Station' : view === 'by-river' ? 'River or catchment' : 'Country')}};
      layout.shapes = reference(sourceRows, param, control.matrix.value, unit);
    } else if (view === 'exceedances') {
      method = 'wq-exceedances-method';
      const evaluated = sourceRows.filter(isQuantified).flatMap(row => {
        const ref = applicableReference([row], param, control.matrix.value, unit);
        return ref ? [{...row, reference_value: ref.value, reference_url: ref.url}] : [];
      });
      sourceRows = evaluated.filter(row => Number(row.value_numeric) > row.reference_value);
      traces = stationSeries(sourceRows).filter(trace => trace.mode === 'markers');
      pointCount = traces.reduce((sum, trace) => sum + trace.x.length, 0);
      layout.shapes = reference(sourceRows, param, control.matrix.value, unit);
      message = evaluated.length ? 'wq-no-exceedances' : 'wq-no-applicable-threshold';
    } else if (['paired', 'rain', 'discharge'].includes(view)) {
      let pairs;
      let horizontal;
      if (view === 'paired') {
        pairs = matchesForPaired(sourceRows, pool.filter(row => measureKey(row) === control.x.value && dated(bounds)(row)));
        horizontal = measureLabel(control.x.value);
        method = 'wq-paired-method';
      } else {
        const parameter = view === 'rain' ? 'rainfall' : 'river_discharge';
        const x = uniqueIndex(hydro.filter(row => row.analyte_normalized === parameter), row => [row.paired_site_id || row.site_id, row.sample_date].join('|'));
        pairs = sourceRows.filter(row => iso.test(row.sample_date) && x.get([row.site_id, row.sample_date].join('|')))
          .map(y => ({y, x: x.get([y.site_id, y.sample_date].join('|'))}));
        const units = [...new Set(pairs.map(pair => pair.x.unit_normalized))];
        if (units.length > 1) pairs = [];
        horizontal = t(view === 'rain' ? 'wq-rainfall-value' : 'wq-discharge-value') + ' (' + (units[0] || (view === 'rain' ? 'mm' : 'm³/s')) + ')';
        method = 'wq-hydro-pair-method';
        message = 'wq-no-hydro-pairs';
      }
      const numeric = pairs.filter(pair => isQuantified(pair.x) && isQuantified(pair.y));
      traces = plotPairs(numeric);
      pointCount = numeric.length;
      sourceRows = pairRows(pairs);
      layout.xaxis = {type: 'linear', tickformat: '.3~g', title: {text: horizontal}};
      layout.shapes = reference(sourceRows, param, control.matrix.value, unit);
    } else if (view === 'events') {
      method = 'wq-events-method';
      message = 'wq-no-event-pairs';
      const eventDate = targeted?.kind === 'incident' && targeted.date;
      if (eventDate && iso.test(eventDate) && mode.directions.size) {
        const key = row => {
          const [start, end] = waterWindow(row);
          return end && end < eventDate ? 'before' : start && start > eventDate ? 'after' : '';
        };
        const sides = ['before', 'after'].map(direction => [direction, sourceRows.filter(row => isQuantified(row) && key(row) === direction)]);
        if (sides.every(([, rows]) => rows.length)) {
          sourceRows = sides.flatMap(([, rows]) => rows);
          traces = sides.map(([direction, rows]) => ({type: 'box', name: t('wq-' + direction), y: rows.map(row => Number(row.value_numeric)), boxpoints: 'all'}));
          pointCount = sourceRows.length;
          layout.xaxis = {type: 'category', tickformat: '', title: {text: eventDate}};
        } else sourceRows = [];
      } else sourceRows = [];
    } else if (view === 'coverage') {
      method = 'wq-coverage-method';
      sourceRows = rowsWithDates(sourceRows);
      if (sourceRows.length) {
        const labels = new Map(sourceRows.map(row => [row.site_id, row.site_name]));
        const years = [...new Set(sourceRows.map(row => waterWindow(row)[0].slice(0, 4)))].sort();
        const extent = Array.from({length: Number(years.at(-1)) - Number(years[0]) + 1}, (_, index) => String(Number(years[0]) + index));
        const frequencies = bins(sourceRows.map(row => row.site_id + '|' + waterWindow(row)[0].slice(0, 4)));
        const keys = [...labels.keys()];
        traces = [{
          type: 'heatmap', x: extent, y: keys,
          z: keys.map(key => extent.map(year => frequencies.get(key + '|' + year) || 0)),
          text: keys.map(key => extent.map(() => safe(labels.get(key)))),
          xgap: 1, ygap: 1, zmin: 0, colorscale: [[0, '#F8FAFC'], [.14, '#d6e7ef'], [1, '#236780']],
          colorbar: {title: {text: t('Records')}, thickness: 12},
          hovertemplate: '%{text}<br>%{x} · %{z}<extra></extra>',
        }];
        pointCount = sourceRows.length;
        layout.height = Math.min(760, Math.max(360, 18 * keys.length + 100));
        layout.xaxis = {type: 'category', tickformat: '', title: {text: t('Year')}};
        layout.yaxis = {type: 'category', tickvals: keys, ticktext: keys.map(key => safe(labels.get(key))), title: {text: t('Station')}};
      }
    }
    byId('wq-chart-title').textContent = title;
    byId('wq-plot').setAttribute('aria-label', title);
    byId('wq-plot').dataset.normalHeight = layout.height;
    const limits = sourceRows.filter(isLimit).length;
    byId('wq-context').textContent = [
      axis, count(pointCount) + ' ' + t('plotted of') + ' ' + count(sourceRows.length) + ' ' + t('records'),
      limits ? count(limits) + ' ' + t('below reporting limit') : '', hydrology ? atlasText() : versionText(),
    ].filter(Boolean).join(' · ');
    byId('wq-method').textContent = t(method);
    if (fullscreen()) layout.height = Math.max(320, byId('wq-chart-panel').clientHeight - 235);
    plot('wq', traces, layout, correctDates ? message : 'Choose an end date on or after the start date.');
    sourceGrid(sourceRows);
  }

  function drawActivity() {
    const selection = scope();
    const view = activityView.value;
    const source = atlasRows.filter(row => geographic(row, selection, riverKey));
    const only = { 'mine-country': ['mine'], 'mine-type': ['mine'], 'industry-type': ['industry'],
      barriers: ['dam', 'reservoir'], incidents: ['incident'], aquaculture: ['aquaculture'] }[view] || [];
    const rows = source.filter(row => only.includes(row.kind));
    const unknown = t('Unknown');
    const classification = row => row.properties?.subtype || unknown;
    const aggregate = {
      'mine-country': row => display(row.country),
      'mine-type': classification,
      'industry-type': classification,
      barriers: row => display(row.country) + ' · ' + t(atlasKinds[row.kind]),
      incidents: row => /^\d{4}/.test(row.date) ? row.date.slice(0, 4) : '',
    }[view];
    const timeline = view === 'incidents';
    const quantities = view === 'aquaculture';
    const grouped = quantities ? rows.map(row => [row.properties.province, Number(row.properties.production_as_reported)])
      : [...bins(rows.map(aggregate).filter(Boolean))];
    const entries = grouped.sort(timeline ? ([a], [b]) => a.localeCompare(b) : (a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
    const axis = {type: 'linear', tickformat: 'd', title: {text: t(quantities ? 'wq-production' : 'Records') + (quantities ? ' (t)' : '')}, rangemode: 'tozero'};
    byId('activity-method').textContent = t(quantities ? 'wq-production-method' : 'wq-inventory-method');
    byId('activity-context').textContent = count(rows.length) + ' ' + t('source records') + (atlasText() ? ' · ' + atlasText() : '');
    byId('activity-plot').setAttribute('aria-label', label('wq-', view));
    plot('activity', bar(entries, timeline ? 'y' : 'x'), {
      height: Math.max(310, entries.length * 23 + 95), margin: {l: 22, r: 22, t: 12, b: 55},
      xaxis: timeline ? {type: 'category', title: {text: t('Year')}, tickformat: ''} : axis, yaxis: timeline ? axis : {type: 'category'},
    }, 'wq-no-activity');
    activityGrid(rows.map(row => ({
      feature_id: row.id, name: row.name, country: row.country, category: row.kind, river: row.river || '',
      subtype: row.properties?.subtype || '', reported_date: row.date || '', evidence_status: row.evidence, source_url: row.sourceUrl,
      source_locator: row.sourceLocator, production_as_reported: row.properties?.production_as_reported || '',
      production_unit: row.properties?.production_unit || '', atlas_version: atlasVersion || '', latitude: row.lat ?? '', longitude: row.lon ?? '',
    })));
  }

  function drawImpacts() {
    const selection = scope();
    const shown = atlasRows.filter(row => ['incident', 'waste', 'dredging', 'evidence'].includes(row.kind) && geographic(row, selection, riverKey));
    if (selection.selected && focus.has(selection.selected.kind) && !isStation(selection.selected)) {
      const target = selection.selected;
      if (!shown.includes(target)) shown.unshift(target);
    }
    const content = element('div', null, 'wq-impact-list');
    for (const row of shown.slice(0, 36)) {
      const block = element('details', null, 'wq-impact');
      block.append(element('summary', row.name), element('p', [row.date, display(row.country), t(row.evidence)].filter(Boolean).join(' · '), 'subline'));
      if (row.properties?.environmental_findings || row.summary) {
        block.append(element('p', row.properties?.environmental_findings || row.summary));
      }
      const refs = element('p', null, 'wq-impact-refs');
      refs.append(link(row.sourceUrl, t('Original source')));
      if (row.sourceLocator) refs.append(element('span', row.sourceLocator, 'subline'));
      block.append(refs);
      content.append(block);
    }
    byId('wq-impacts').replaceChildren(shown.length ? content : element('p', t('wq-no-impact'), 'subline'));
  }

  function changedScope() {
    const state = scope();
    const names = [state.country && display(state.country), state.river && state.river, state.selected && locationName(state.selected)].filter(Boolean);
    byId('wq-location').textContent = names.join(' · ') || t('wq-basin');
    byId('wq-location').removeAttribute('data-i18n');
    byId('wq-reset').disabled = !names.length;
    if (state.selected?.kind === 'incident') control.view.value = 'events';
    else if (['dam', 'reservoir'].includes(state.selected?.kind)) control.view.value = 'hydrology';
    else if (['events', 'hydrology'].includes(control.view.value)) control.view.value = 'trends';
    drawWater();
    drawActivity();
    drawImpacts();
  }

  function localize() {
    options(control.view, views.map(view => [view, 'wq-' + view]), {all: null});
    options(activityView, activityViews.map(view => [view, 'wq-' + view]), {all: null});
    const state = scope();
    const names = [state.country && display(state.country), state.river, state.selected && locationName(state.selected)].filter(Boolean);
    byId('wq-location').textContent = names.join(' · ') || t('wq-basin');
    drawWater();
    drawActivity();
    drawImpacts();
  }
  byId('wq-filters').addEventListener('submit', event => event.preventDefault());
  byId('wq-filters').addEventListener('change', event => {
    if (['wq-country', 'wq-river', 'wq-site'].includes(event.target.id)) return;
    preferred = null;
    drawWater();
  });
  activityView.addEventListener('change', drawActivity);
  byId('wq-reset').addEventListener('click', clear);
  document.addEventListener('mekong-language', localize);
  onScope(() => {preferred = null; changedScope();});
  localize();
  changedScope();
  if (views.includes(initial?.view)) {
    control.view.value = initial.view;
    control.matrix.value = '';
    control.measure.value = '';
    drawWater();
  }
}

export function startWaterDashboard({
  release, records: atlasRows = [], atlasVersion = '', scope = () => ({}), onScope = () => {}, clear = () => {},
  riverKey = value => (value || '').toLowerCase(), extensionVersion = '', initial = {}, onData = () => {},
} = {}) {
  let initialized = false;
  async function init() {
    if (initialized) return;
    initialized = true;
    try {
      const manifest = release || await releaseInfo();
      const [measurements, addition, hydro] = await Promise.allSettled([
        recordsFor(manifest, 'water'), publicCSV('water-measurements'), publicCSV('water-hydrology'), loadPlotly(),
      ]);
      const byID = new Map([...(measurements.value || []), ...(addition.value || [])].map(row => [row.release_record_id, row]));
      const water = [...byID.values()];
      onData(water);
      installDashboard({
        release: manifest, water,
        hydro: hydro.value || [], atlasRows, atlasVersion, scope, onScope, clear, riverKey, extensionVersion, initial,
      });
    } catch (error) {
      console.error(error);
      for (const id of ['wq-context', 'activity-context']) byId(id).textContent = t('wq-load-error');
    }
  }
  init();
}
