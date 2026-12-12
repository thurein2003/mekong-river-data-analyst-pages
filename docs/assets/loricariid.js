import {byId, count, countries, element, fetchFile, link, options, parseCSV, tablePanel, downloadCSV} from './common.js';
import {plot, values, windowLabel} from './charts.js';
import {locale, t} from './language.js';

const prefix = 'pleco-';
const tr = key => t(prefix + key);
const node = key => byId(prefix + key);
const countryNames = {...countries, BR: 'Brazil', BO: 'Bolivia', PE: 'Peru', GF: 'French Guiana',
  GY: 'Guyana', SR: 'Suriname', MY: 'Malaysia', PH: 'Philippines', ID: 'Indonesia'};
const countryName = code => code ? t(countryNames[code] || code) : tr('global');
const scopeNames = {mekong: 'scope-mekong', context: 'scope-context', native_range: 'scope-native', global: 'global'};
const scopeName = code => scopeNames[code] ? tr(scopeNames[code]) : code;
const photoSource = 'https://doi.org/10.1371/journal.pone.0333933.g001';
const speciesSource = 'https://nas.er.usgs.gov/queries/factsheet.aspx?speciesid=767';
const credit = 'Sharma et al. (2025)';
const regions = {
  mouth: ['oral-disc', 'c', photoSource],
  armor: ['lateral', 'a', photoSource],
  dorsal: ['lateral', 'a', speciesSource],
  pectoral: ['lateral', 'a', photoSource],
  pattern: ['underside', 'b', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6517723/'],
  air: ['lateral', 'a', 'https://doi.org/10.1111/jfb.70012'],
};
const points = [...document.querySelectorAll('[data-region]')];
let selectedRegion = 'mouth';

function anatomy() {
  const [panel, number, source] = regions[selectedRegion];
  const figure = element('figure', null, 'pleco-selected-photo');
  const image = element('img');
  image.src = 'assets/loricariid/' + panel + '.webp';
  image.alt = tr('photo-' + panel);
  const caption = element('figcaption');
  caption.append(link(photoSource, credit + ', Fig. 1' + number), ' · ',
    link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'));
  const photoLink = element('a');
  photoLink.href = image.src;
  photoLink.target = '_blank';
  photoLink.rel = 'noopener noreferrer';
  photoLink.setAttribute('aria-label', tr('enlarge-photo') + ' · ' + image.alt);
  photoLink.append(image);
  figure.append(photoLink, caption);
  node('region-title').textContent = tr('region-' + selectedRegion);
  node('region-text').textContent = tr('function-' + selectedRegion);
  node('region-media').replaceChildren(figure);
  node('region-source').replaceChildren(link(source, tr('anatomy-source')));
  for (const point of points) {
    point.setAttribute('aria-pressed', String(point.dataset.region === selectedRegion));
    point.setAttribute('aria-label', tr('region-' + point.dataset.region));
  }
}
for (const point of points) point.addEventListener('click', () => {
  selectedRegion = point.dataset.region;
  anatomy();
});
anatomy();
document.addEventListener('mekong-language', anatomy);

const historic = ['#pathology', '#scientific-evidence', '#visible-title', '#photo-title'];
if (historic.includes(location.hash)) location.replace('fish-pathology.html' + location.hash);
for (const id of ['pleco-identification', 'pleco-myanmar']) {
  if (location.hash === '#' + id) byId(id).open = true;
}

const read = async file => parseCSV(await (await fetchFile('data/loricariid-' + file + '.csv')).text());
const results = await Promise.allSettled([
  read('occurrences'), read('evidence'), read('media'),
  fetchFile('data/loricariid-release.json').then(response => response.json()),
  fetchFile('data/map-boundaries.json').then(response => response.json()),
]);
const [occurrences, evidence, media, release, boundaries] = results.map(result => result.value);
const version = release?.version || occurrences?.[0]?.release_version || evidence?.[0]?.release_version;
const moment = row => windowLabel([row.observed_from, row.observed_to]);
const rowSource = row => {
  const cell = element('div');
  cell.append(link(row.source_url, row.source_id?.startsWith('gbif-') ? 'GBIF' : t('Publisher')));
  if (row.source_locator) cell.append(element('span', row.source_locator, 'subline'));
  if (row.source_credit) cell.append(element('span', row.source_credit + ' · ' + row.license, 'subline'));
  if (row.original_record_url) cell.append(link(row.original_record_url, tr('original-record')));
  return cell;
};
const evidenceTitle = row => {
  const key = 'pleco-study-' + row.id;
  return t(key) === key ? row.title_en : t(key);
};
const evidenceText = row => {
  const key = 'pleco-finding-' + row.id;
  return t(key) === key ? row.description_en : t(key);
};
const views = ['timeline', 'basins', 'origin-count', 'ecological', 'communities', 'samples', 'frequency'];
const order = ['history', 'feeding', 'reproduction', 'adaptation', 'surveys', 'interactions', 'habitat',
  'communities', 'uses', 'management', 'safety'];
const mediaTable = tablePanel(node('media'), node('media-pagination'), [
  ['Publisher', row => link(row.source_url, row.publisher || tr('social-lead'))],
  ['Publication date', row => row.publication_date || t('Date unavailable')],
  ['Location', row => row.reported_location],
  ['Observation date', row => row.reported_event_date],
  ['pleco-evidence-status', row => t(row.evidence_status) + ' · ' + t(row.access_status)],
  ['pleco-source-summary', row => {
    const cell = element('div');
    if (row.title_original) {
      const title = element('div', row.title_original);
      title.lang = 'my';
      cell.append(title);
    }
    if (row.original_summary) {
      const original = element('p', row.original_summary, 'subline');
      original.lang = 'my';
      cell.append(original);
    }
    if (locale() !== 'my') cell.append(element('p', (locale() === 'th' ? row.thai_translation : row.english_translation) || '', 'subline'));
    cell.append(element('span', row.access_date + ' · ' + t(row.media_reuse), 'subline'));
    return cell;
  }],
], 6);

function science() {
  const target = node('evidence');
  const openGroups = new Set([...target.querySelectorAll('details[open]')].map(group => group.dataset.group));
  if (!evidence) target.replaceChildren(element('p', tr('load-error'), 'empty'));
  else target.replaceChildren(...order.flatMap(group => {
    const rows = evidence.filter(row => row.group === group);
    if (!rows.length) return [];
    const details = element('details');
    details.dataset.group = group;
    details.open = openGroups.has(group);
    details.append(element('summary', tr('group-' + group)));
    for (const row of rows) {
      const section = element('div', null, 'pleco-finding');
      const description = element('p', evidenceText(row));
      section.append(element('h3', evidenceTitle(row)), description, element('p', [
        row.country && countryName(row.country), row.observed_from ? moment(row) : row.published_date,
        t(row.evidence_status),
      ].filter(Boolean).join(' · '), 'subline'), rowSource(row));
      details.append(section);
    }
    return [details];
  }));
  if (media) mediaTable(media);
  else node('media').replaceChildren(element('p', tr('load-error'), 'empty'));
}

const plotView = node('view'), country = node('country'), scope = node('scope');
const chartRecordTable = tablePanel(node('table'), node('pagination'), [
  ['pleco-record', row => row.scientific_name || evidenceTitle(row)],
  ['Country', row => countryName(row.country)],
  ['pleco-scope', row => [scopeName(row.basin_scope), row.basin, row.locality].filter(Boolean).join(' · ')],
  ['Observation date', row => moment(row)],
  ['pleco-reported-value', row => [row.value || row.individual_count, row.unit].filter(Boolean).join(' ')],
  ['pleco-evidence-status', row => [t(row.evidence_status), row.notes || evidenceText(row)].filter(Boolean).join(' · ')],
  ['Sources', rowSource],
]);
const plotted = row => row.observed_from && row.observed_to && row.observed_from.slice(0, 4) === row.observed_to.slice(0, 4);
const colors = {'native_range': '#256681', 'mekong': '#B91C1C', 'context': '#65508D', 'global': '#5D6F78'};
const scopeOrder = ['mekong', 'context', 'native_range', 'global'];
const chartType = new Set(['ecological', 'communities', 'samples', 'frequency']);
function selections() {
  options(plotView, views.map(key => [key, 'pleco-view-' + key]), {all: null});
  options(country, values([...(occurrences || []), ...(evidence || [])], 'country', countryName), {all: 'All countries'});
  options(scope, scopeOrder.map(key => [key, prefix + scopeNames[key]]), {all: 'All'});
}
const keep = row => (!country.value || row.country === country.value) && (!scope.value || row.basin_scope === scope.value);
function grouped(rows, key, render = value => value) {
  const bins = new Map();
  for (const row of rows) {
    const name = render(row[key]);
    bins.set(name, (bins.get(name) || 0) + 1);
  }
  return [...bins.entries()];
}
function bars(bins, color) {
  return {
    type: 'bar', orientation: 'h', x: bins.map(([, n]) => n), y: bins.map(([key]) => key),
    marker: {color}, hovertemplate: '%{y}<br>%{x}<extra></extra>',
  };
}

let chartRows = [];
let currentView = 'timeline';
function charts() {
  currentView = plotView.value;
  const evidenceView = chartType.has(currentView);
  const rows = (evidenceView ? evidence : occurrences)?.filter(keep) || [];
  const series = [];
  let plottedRows = rows;
  const horizontal = currentView !== 'timeline';
  const yTitle = tr(evidenceView ? 'study-count' : 'record-count');
  let settings = {
    height: 298, margin: {t: 8, r: 16, b: 43, l: 50},
    xaxis: {type: 'linear', tickformat: 'd', title: {text: t('Year')}},
    yaxis: {title: {text: yTitle}, tickformat: 'd', rangemode: 'tozero', nticks: 6},
  };
  if (horizontal) {
    settings = {margin: {t: 10, r: 16, b: 48, l: 22}, height: 298,
      xaxis: {type: 'linear', tickformat: 'd', rangemode: 'tozero', title: {text: currentView === 'samples' ? tr('fish-count') : yTitle}},
      yaxis: {type: 'category', automargin: true}};
  }
  if (currentView === 'timeline') {
    plottedRows = rows.filter(plotted);
    if (plottedRows.length) {
      const years = grouped(plottedRows, 'observed_from', date => date.slice(0, 4)).sort();
      const labels = years.map(([year]) => Number(year));
      const totals = years.map(([, n]) => n);
      const span = labels.at(-1) - labels[0];
      settings.xaxis.dtick = [40, 20, 10, 5, 1].find(step => span >= step * 3) || 1;
      if (Math.max(...totals) < 6) settings.yaxis.dtick = 1;
      series.push({type: 'bar', x: labels, y: totals, width: .85,
        marker: {color: colors.mekong}, hovertemplate: '%{x:.0f}<br>%{y}<extra></extra>'});
    }
  } else if (currentView === 'basins') {
    if (rows.length) {
      settings.barmode = 'stack';
      settings.showlegend = true;
      settings.legend = {orientation: 'h', y: -.24};
      settings.height = Math.max(260, 21 * grouped(rows, 'country').length + 125);
      const countriesInChart = [...new Set(rows.map(row => row.country))].sort((a, b) => countryName(b).localeCompare(countryName(a)));
      settings.yaxis.categoryorder = 'array';
      settings.yaxis.categoryarray = countriesInChart.map(countryName);
      for (const key of scopeOrder) {
        const bins = grouped(rows.filter(row => row.basin_scope === key), 'country', countryName);
        if (bins.length) series.push({...bars(bins, colors[key]), name: scopeName(key)});
      }
    }
  } else if (currentView === 'origin-count' && rows.length) {
    const bins = grouped(rows, 'origin', key => tr(key === 'native' ? 'native-origin' : 'non-native'));
    series.push(bars(bins, bins.map(([name]) => name === tr('native-origin') ? colors.native_range : colors.mekong)));
  } else if (currentView === 'frequency') {
    plottedRows = rows.filter(row => row.unit === 'frequency class');
    if (plottedRows.length) {
      const names = plottedRows.map(evidenceTitle);
      settings.xaxis = {type: 'category', categoryorder: 'array', categoryarray: ['+', '++', '+++'],
        tickvals: ['+', '++', '+++'], range: [-.3, 2.3], title: {text: tr('frequency-class')}};
      settings.height = 275;
      series.push({type: 'scatter', mode: 'markers', x: plottedRows.map(row => row.value), y: names,
        marker: {color: colors.mekong, size: 13, symbol: 'diamond'},
        hovertemplate: '%{y}<br>%{x}<extra></extra>'});
    }
  } else if (currentView === 'samples') {
    plottedRows = rows.filter(row => row.group === 'surveys' && row.unit === 'fish' && Number(row.value) > 0);
    if (plottedRows.length) series.push(bars(plottedRows.map(row => [evidenceTitle(row), Number(row.value)]), colors.native_range));
  } else if (evidenceView) {
    const groups = currentView === 'communities' ? ['communities', 'uses'] : ['interactions', 'habitat'];
    plottedRows = rows.filter(row => groups.includes(row.group) && row.category);
    if (plottedRows.length) series.push(bars(grouped(plottedRows, 'category', key => tr('impact-' + key)), colors.mekong));
  }
  chartRows = currentView === 'timeline' ? rows : plottedRows;
  const context = [count(plottedRows.length) + ' ' + t('source records'), version && 'v' + version].filter(Boolean);
  const dateBounds = plottedRows.flatMap(row => [row.observed_from, row.observed_to]).filter(Boolean).sort();
  if (dateBounds.length) context.push(windowLabel([dateBounds[0].slice(0, 4), dateBounds.at(-1).slice(0, 4)]));
  node('count').textContent = context.join(' · ');
  const excluded = currentView === 'timeline' && chartRows.length - plottedRows.length;
  node('method').textContent = tr('method-' + currentView) + (excluded ? ' ' + count(excluded) + ' ' + tr('undated') : '');
  node('plot').setAttribute('aria-label', tr('view-' + currentView));
  plot('pleco', series, settings, (!evidenceView && !occurrences) || (evidenceView && !evidence) ? 'pleco-load-error' : 'pleco-no-plot');
  node('rows').textContent = count(chartRows.length) + ' ' + t('source records');
  node('download').disabled = !chartRows.length;
  chartRecordTable(chartRows);
}
node('download').addEventListener('click', () => {
  const name = chartType.has(currentView) ? 'study-evidence' : 'occurrences';
  downloadCSV(chartRows, 'loricariid-' + name + '-v' + version + '.csv');
});
for (const select of [plotView, country, scope]) select.addEventListener('change', charts);

let mapMode = 'asia';
let shownMarker = [];
const mapNotice = node('map-status');
const mapSelection = node('map-selection');
function selectMarker(rows) {
  shownMarker = rows;
  mapSelection.hidden = !rows.length;
  mapSelection.replaceChildren();
  for (const row of rows) {
    const line = element('span', null, 'pleco-marker-info');
    line.append(element('i', row.scientific_name), ' · ', row.locality || countryName(row.country), ' · ',
      moment(row), ' · ', t(row.evidence_status), ' · ', link(row.source_url, row.id));
    mapSelection.append(line);
  }
}
function map() {
  if (!window.L || !occurrences) {
    const unavailable = () => { mapNotice.textContent = tr('load-error'); };
    unavailable();
    document.addEventListener('mekong-language', unavailable);
    return;
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mapNode = node('map');
  const view = L.map(mapNode, {scrollWheelZoom: false, minZoom: 2, maxZoom: 12, zoomSnap: .25, zoomAnimation: !reduced.matches});
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(view);
  const drawn = L.layerGroup().addTo(view);
  const pointsLayer = L.markerClusterGroup ? L.markerClusterGroup({
    maxClusterRadius: 38, showCoverageOnHover: false, animate: !reduced.matches,
    iconCreateFunction: cluster => L.divIcon({
      className: 'pleco-map-cluster', iconSize: [31, 31],
      html: String(cluster.getAllChildMarkers().reduce((total, marker) => total + marker.options.recordCount, 0)),
    }),
  }).addTo(view) : L.layerGroup().addTo(view);
  if (boundaries?.sources?.basin?.source_url) {
    view.attributionControl.addAttribution(
      '<a href="https://datacatalog.worldbank.org/infrastructure-data/search/dataset/0041426/major-river-basins-of-the-world">World Bank basin boundary</a>'
    );
  }
  const basin = boundaries?.features?.find(feature => feature.properties.layer === 'basin');
  const basinLayer = basin ? L.geoJSON(basin, {interactive: false, style: {
    weight: 1.35, color: '#256681', fillColor: '#256681', fillOpacity: .08, dashArray: '5 3',
  }}) : null;
  const groups = [...document.querySelectorAll('[data-pleco-map]')];
  const status = () => {
    const records = occurrences.filter(row => keep(row) && (row.origin === 'native') === (mapMode === 'native'));
    const points = records.filter(row => row.lat && row.lon);
    mapNotice.textContent = points.length
      ? count(points.length) + '/' + count(records.length) + ' ' + tr('mapped')
      : tr('no-map-points');
    const legend = node('map-legend');
    legend.replaceChildren(...(mapMode === 'native' ? ['native_range'] : ['mekong', 'context'])
      .map(key => {
        const item = element('span', scopeName(key), 'pleco-legend-key');
        item.style.setProperty('--marker', colors[key]);
        return item;
      }));
    if (shownMarker.length) selectMarker(shownMarker);
    return points;
  };
  let pendingBounds;
  function fitWhenVisible() {
    if (!pendingBounds || !mapNode.clientWidth) return;
    view.fitBounds(pendingBounds, {padding: [15, 15], maxZoom: 7, animate: false});
    pendingBounds = null;
  }
  function render() {
    selectMarker([]);
    const points = status(), localities = new Map();
    drawn.clearLayers();
    pointsLayer.clearLayers();
    if (mapMode === 'asia' && basinLayer) drawn.addLayer(basinLayer);
    for (const row of points) {
      const key = row.lat + ',' + row.lon;
      if (!localities.has(key)) localities.set(key, []);
      localities.get(key).push(row);
    }
    for (const rows of localities.values()) {
      const first = rows[0], color = colors[first.basin_scope];
      const marker = L.marker([Number(first.lat), Number(first.lon)], {
        icon: L.divIcon({className: 'pleco-map-pin', html: '<span style="--marker:' + color + '">' +
          (rows.length === 1 ? '' : rows.length) + '</span>', iconSize: [24, 24]}),
        recordCount: rows.length,
        title: (first.locality || countryName(first.country)) + ' · ' + count(rows.length) + ' ' + t('source records'),
      });
      marker.on('add', () => {
        const icon = marker.getElement();
        if (!icon) return;
        icon.setAttribute('aria-label', marker.options.title);
        icon.onkeydown = event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          event.stopPropagation();
          selectMarker(rows);
        };
      });
      marker.on('click', () => selectMarker(rows));
      marker.addTo(pointsLayer);
    }
    const bounds = mapMode === 'native' ? [[-17, -80], [11, -44]] : [[-11, 94], [32, 128]];
    pendingBounds = points.length && (country.value || scope.value)
      ? L.latLngBounds(points.map(row => [Number(row.lat), Number(row.lon)]))
      : bounds;
    fitWhenVisible();
    for (const button of groups) button.setAttribute('aria-pressed', String(button.dataset.plecoMap === mapMode));
  }
  for (const button of groups) button.addEventListener('click', () => {
    mapMode = button.dataset.plecoMap;
    render();
  });
  for (const select of [country, scope]) select.addEventListener('change', () => {
    const origins = new Set(occurrences.filter(keep).map(row => row.origin));
    if (origins.size === 1) mapMode = origins.has('native') ? 'native' : 'asia';
    render();
  });
  document.addEventListener('mekong-language', status);
  new ResizeObserver(() => {
    if (!mapNode.clientWidth) return;
    view.invalidateSize();
    fitWhenVisible();
  }).observe(mapNode);
  render();
}

const panelButtons = [...document.querySelectorAll('[data-pleco-view]')];
for (const button of panelButtons) button.addEventListener('click', () => {
  node('views').dataset.activeView = button.dataset.plecoView;
  for (const control of panelButtons) control.setAttribute('aria-pressed', String(control === button));
});

let chartWidth = 0;
new ResizeObserver(([entry]) => {
  const {width} = entry.contentRect;
  if (width === chartWidth) return;
  chartWidth = width;
  const chart = node('plot');
  if (width && !chart.hidden && chart.classList.contains('js-plotly-plot')) {
    Plotly.Plots.resize(chart).catch(() => {});
  }
}).observe(node('chart-pane'));

function localize() {
  for (const target of document.querySelectorAll('[data-aria]')) target.setAttribute('aria-label', t(target.dataset.aria));
  selections();
  charts();
  science();
}
document.addEventListener('mekong-language', localize);
localize();
map();
