import {t} from './language.js';
import {byId, count, countries, downloadCSV, element, fetchFile, label, link, options, parseCSV, releaseInfo, tablePanel} from './common.js';

const topics = ['water', 'fish', 'hydrology', 'maps', 'pressures', 'news', 'imagery', 'methods'];
const collections = [
  ['release', 'Dataset release'], ['gis', 'Map and standards'], ['documentary', 'Fish documentary'],
  ['species', 'Species catalog'], ['loricariid', 'pleco-data-sources'], ['references', 'resources-other-references'],
];
const topicLabel = topic => t('resources-topic-' + topic);
const normalize = string => string.normalize('NFKD').toLocaleLowerCase();
const controls = Object.fromEntries(['search', 'collection', 'country', 'status'].map(key => [key, byId('source-' + key)]));
const download = byId('source-download');
const params = new URLSearchParams(location.search);
let topic = topics.includes(params.get('topic')) ? params.get('topic') : '';

try {
  const [release, rows] = await Promise.all([
    releaseInfo(),
    fetchFile('data/resource-catalog.csv').then(response => response.text()).then(parseCSV),
  ]);
  const monitoring = rows.filter(row => row.catalog_collection === 'release');
  if (monitoring.length !== release.files.sources.rows || monitoring.some(row => row.dataset_version !== release.version)) {
    throw new Error('Resource catalog must be rebuilt for the current monitoring release');
  }
  const atlas = rows.find(row => row.release_source_id.startsWith('gis:integration-'));
  const collectionVersions = {
    release: 'v' + release.version,
    gis: atlas?.dataset_version && 'Atlas v' + atlas.dataset_version,
    species: rows.find(row => row.catalog_collection === 'species')?.dataset_version,
    loricariid: rows.find(row => row.catalog_collection === 'loricariid')?.dataset_version,
  };

  const allCountries = {...countries, BO: 'Bolivia', BR: 'Brazil', PE: 'Peru', GF: 'French Guiana', GY: 'Guyana',
    SR: 'Suriname', PH: 'Philippines', ID: 'Indonesia', MY: 'Malaysia', IN: 'India'};
  const countryNames = codes => codes.split('|').filter(Boolean).map(code => t(allCountries[code] || code)).join(', ');
  const topicButtons = new Map();
  for (const id of ['', ...topics]) {
    const button = element('button');
    button.type = 'button';
    button.addEventListener('click', () => {
      topic = id;
      draw();
    });
    topicButtons.set(id, button);
    byId('resource-topics').append(button);
  }

  function labels() {
    options(controls.collection, collections, {all: 'All sources'});
    options(controls.country, Object.entries(allCountries), {all: 'All countries'});
    options(controls.status, [...new Set(rows.map(row => row.status))].sort().map(value => [value, value]), {all: 'All statuses'});
    for (const [id, button] of topicButtons) button.textContent = id ? topicLabel(id) : t('resources-all');
  }

  const show = tablePanel(byId('source-table'), byId('source-pagination'), [
    ['Title and publisher', row => {
      const cell = element('div');
      cell.append(link(row.source_url, row.title || row.release_source_id),
        element('span', [row.publisher, topicLabel(row.resource_topic)].filter(Boolean).join(' · '), 'subline'));
      return cell;
    }],
    ['Coverage', row => {
      const cell = element('div', countryNames(row.country_codes) || t('Location unspecified'));
      if (row.coverage) cell.append(element('span', row.coverage, 'subline'));
      return cell;
    }],
    ['Access and verification', row => {
      const cell = element('div');
      cell.append(element('span', t(row.status), row.license ? 'source-status open' : 'source-status'),
        element('span', row.catalog_collection === 'release' ? label(row.access_status) : row.access_status, 'subline'));
      return cell;
    }],
    ['Reuse', row => row.license ? link(row.license_url, row.license) : t('Source reference')],
    ['Dataset', row => row.dataset_version ? 'v' + row.dataset_version : '—'],
    ['Last checked', row => row.last_checked],
  ], 18);

  let filtered = [];
  function draw() {
    for (const [id, button] of topicButtons) button.setAttribute('aria-pressed', String(topic === id));
    const selected = controls.collection.value;
    const inScope = rows.filter(row => (!topic || row.resource_topic === topic) && (!selected || row.catalog_collection === selected));
    const terms = normalize(controls.search.value.trim()).split(/\s+/).filter(Boolean);
    filtered = inScope.filter(row =>
      (!controls.country.value || row.country_codes.split('|').includes(controls.country.value)) &&
      (!controls.status.value || row.status === controls.status.value) &&
      terms.every(term => normalize([
        row.release_source_id, row.title, row.publisher, row.coverage, countryNames(row.country_codes), row.source_language,
        row.status, topicLabel(row.resource_topic), row.source_url,
      ].join(' ')).includes(term)));
    show(filtered);
    byId('source-count').removeAttribute('data-i18n');
    const version = collectionVersions[selected];
    const tally = `${count(filtered.length)} ${t('of')} ${count(inScope.length)} ${t('resources-references')}`;
    byId('source-count').textContent = version ? tally + ' · ' + version : tally;
    download.disabled = !filtered.length;

    const url = new URL(location.href);
    for (const [key, value] of [['topic', topic], ['collection', selected], ['q', controls.search.value.trim()], ['country', controls.country.value]]) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    history.replaceState(null, '', url);
  }

  controls.search.addEventListener('input', draw);
  for (const id of ['collection', 'country', 'status']) controls[id].addEventListener('change', draw);
  byId('source-filters').addEventListener('submit', event => event.preventDefault());
  byId('source-reset').addEventListener('click', () => {
    topic = '';
    for (const control of Object.values(controls)) control.value = '';
    draw();
    controls.search.focus();
  });
  download.addEventListener('click', () => downloadCSV(filtered, `mekong-references-${topic || 'all'}.csv`));

  byId('license-details').addEventListener('toggle', () => {
    const list = byId('license-list');
    if (!byId('license-details').open || list.hasChildNodes()) return;
    const credits = new Set();
    for (const row of rows.filter(row => row.license && row.license_url)) {
      const key = [row.source_url, row.license_url, row.attribution].join('|');
      if (credits.has(key)) continue;
      credits.add(key);
      const item = element('li');
      item.append(link(row.source_url, row.title), ' · ', link(row.license_url, row.license),
        element('span', row.attribution, 'subline'));
      list.append(item);
    }
  });
  function refresh() {
    labels();
    draw();
  }
  labels();
  controls.collection.value = collections.some(([id]) => id === params.get('collection')) ? params.get('collection') : '';
  controls.search.value = params.get('q') || '';
  if (Object.hasOwn(allCountries, params.get('country'))) controls.country.value = params.get('country');
  document.addEventListener('mekong-language', refresh);
  draw();
} catch (error) {
  console.error(error);
  byId('source-count').setAttribute('data-i18n', 'resources-catalog-error');
  byId('source-count').textContent = t('resources-catalog-error');
}
