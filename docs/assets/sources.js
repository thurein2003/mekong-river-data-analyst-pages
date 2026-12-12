import {t} from './language.js';
import {byId, count, countries, downloadCSV, element, fetchFile, label, link, options, parseCSV, recordsFor, releaseInfo, tablePanel} from './common.js';

const normalize = string => string.normalize('NFKD').toLocaleLowerCase();
try {
  const release = await releaseInfo();
  async function supplemental(file) {
    try {
      return parseCSV(await (await fetchFile(`data/${file}.csv`)).text());
    } catch (error) {
      console.error(error);
      byId('source-warning').hidden = false;
      return [];
    }
  }
  const [releaseRows, references, spatial, species, loricariid, integration] = await Promise.all([
    recordsFor(release, 'sources'), supplemental('documentary-sources'), supplemental('map-sources'), supplemental('species-sources'),
    supplemental('loricariid-sources'), supplemental('atlas-integration-sources'),
  ]);
  const rows = [...releaseRows, ...references, ...spatial, ...integration, ...species, ...loricariid];
  const atlasVersion = integration[0]?.dataset_version || spatial.find(row => row.release_source_id.startsWith('gis:atlas-'))?.dataset_version;
  const loricariidVersion = loricariid[0]?.dataset_version;
  const waterVersion = spatial.find(row => row.release_source_id.startsWith('gis:water-'))?.dataset_version;
  const collection = byId('source-collection');
  const wanted = new URLSearchParams(location.search).get('collection');
  const catalogue = row => row.release_source_id.startsWith('loricariid:') ? 'loricariid' : row.release_source_id.startsWith('documentary:') ? 'documentary' : row.release_source_id.startsWith('gis:') ? 'gis' : row.release_source_id.startsWith('species:') ? 'species' : 'release';
  const search = byId('source-search'), country = byId('source-country'), status = byId('source-status');
  const allCountries = {...countries, BO: 'Bolivia', BR: 'Brazil', PE: 'Peru', GF: 'French Guiana', GY: 'Guyana',
    SR: 'Suriname', PH: 'Philippines', ID: 'Indonesia', MY: 'Malaysia', IN: 'India'};
  function nameList(codes) {return codes.split('|').filter(Boolean).map(code => t(allCountries[code] || code)).join(', ');}
  function labels() {
    options(collection, [['release', 'Dataset release'], ['documentary', 'Fish documentary'], ['gis', 'Map and standards'], ['species', 'Species catalog'], ['loricariid', 'pleco-data-sources']], {all: 'All sources'});
    options(country, Object.entries(allCountries), {all: 'All countries'});
    options(status, [...new Set(rows.map(row => row.status))].sort().map(value => [value, value]), {all: 'All statuses'});
  }
  labels();
  if (['release', 'documentary', 'gis', 'species', 'loricariid'].includes(wanted)) collection.value = wanted;
  const show = tablePanel(byId('source-table'), byId('source-pagination'), [
    ['Title and publisher', row => {
      const cell = element('div');
      cell.append(link(row.source_url, row.title || row.release_source_id), element('span', row.publisher, 'subline'));
      return cell;
    }],
    ['Coverage', row => {
      const cell = element('div', nameList(row.country_codes) || 'Location unspecified');
      cell.append(element('span', row.coverage || 'Date coverage unavailable', 'subline'));
      return cell;
    }],
    ['Access and verification', row => {
      const cell = element('div');
      cell.append(element('span', t(row.status), row.license ? 'source-status open' : 'source-status'),
        element('span', (catalogue(row) === 'release' ? label(row.access_status) : row.access_status) || 'Access status not recorded', 'subline'));
      return cell;
    }],
    ['Reuse', row => row.license ? link(row.license_url, row.license) : 'Source reference'],
    ['Last checked', row => row.last_checked],
  ], 18);
  const index = rows.map(row => [row, normalize(`${row.release_source_id} ${row.title} ${row.publisher} ${row.coverage} ${nameList(row.country_codes)} ${row.source_language} ${row.status}`)]);
  let filtered = [];
  function draw() {
    const inScope = row => !collection.value || collection.value === catalogue(row);
    const scopeCount = rows.filter(inScope).length;
    const terms = normalize(search.value.trim()).split(/\s+/).filter(Boolean);
    filtered = index.filter(([row, text]) => terms.every(term => text.includes(term)) &&
      inScope(row) &&
      (!country.value || row.country_codes.split('|').includes(country.value)) &&
      (!status.value || status.value === row.status)).map(([row]) => row);
    show(filtered);
    const version = collection.value === 'gis' && atlasVersion
      ? 'Atlas v' + atlasVersion + (waterVersion ? ' · ' + t('wq-extension') + ' v' + waterVersion : '')
      : collection.value === 'loricariid' ? 'Loricariidae v' + loricariidVersion
      : collection.value === 'species' ? '' : `v${release.version}`;
    byId('source-count').textContent = `${count(filtered.length)} ${t('of')} ${count(scopeCount)} ${t('sources')}${version ? ` · ${version}` : ''}`;
    byId('source-download').disabled = !filtered.length;
  }
  collection.addEventListener('change', draw);
  search.addEventListener('input', draw);
  country.addEventListener('change', draw);
  status.addEventListener('change', draw);
  byId('source-filters').addEventListener('submit', event => event.preventDefault());
  byId('source-reset').addEventListener('click', () => { search.value = country.value = status.value = collection.value = ''; draw(); search.focus(); });
  byId('source-download').addEventListener('click', () => {
    const filename = collection.value === 'gis' && atlasVersion ? `atlas-source-catalog-v${atlasVersion}.csv`
      : collection.value === 'loricariid' ? 'loricariid-sources-v' + loricariidVersion + '.csv'
      : `source-catalog-v${release.version}.csv`;
    downloadCSV(filtered, filename);
  });
  for (const row of rows.filter(row => row.license)) {
    const item = element('li');
    item.append(link(row.source_url, row.title), document.createTextNode(' · '), link(row.license_url, row.license), element('span', row.attribution, 'subline'));
    byId('license-list').append(item);
  }
  document.addEventListener('mekong-language', () => {labels(); draw();});
  draw();
} catch (error) {
  console.error(error);
  byId('source-count').textContent = 'The catalog could not load. The full CSV remains linked in the reuse section.';
  byId('source-download').disabled = true;
}
