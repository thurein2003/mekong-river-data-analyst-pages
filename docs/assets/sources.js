import {byId, count, countries, countryLabel, downloadCSV, element, label, link, options, recordsFor, releaseInfo, tablePanel} from './common.js';

const normalize = string => string.normalize('NFKD').toLocaleLowerCase();
try {
  const release = await releaseInfo();
  const rows = await recordsFor(release, 'sources');
  const search = byId('source-search'), country = byId('source-country'), status = byId('source-status');
  options(country, Object.entries(countries), {all: 'All countries'});
  options(status, [...new Set(rows.map(row => row.status))].sort().map(value => [value, value]), {all: 'All statuses'});
  const show = tablePanel(byId('source-table'), byId('source-pagination'), [
    ['Title and publisher', row => {
      const cell = element('div');
      cell.append(link(row.source_url, row.title || row.release_source_id), element('span', row.publisher, 'subline'));
      return cell;
    }],
    ['Coverage', row => {
      const cell = element('div', countryLabel(row.country_codes) || 'Location unspecified');
      cell.append(element('span', row.coverage || 'Date coverage unavailable', 'subline'));
      return cell;
    }],
    ['Access and verification', row => {
      const cell = element('div');
      cell.append(element('span', row.status, row.license ? 'source-status open' : 'source-status'),
        element('span', label(row.access_status) || 'Access status not recorded', 'subline'));
      return cell;
    }],
    ['Reuse', row => row.license ? link(row.license_url, row.license) : 'Source reference'],
    ['Last checked', row => row.last_checked],
  ], 18);
  const index = rows.map(row => [row, normalize(`${row.release_source_id} ${row.title} ${row.publisher} ${row.coverage} ${countryLabel(row.country_codes)}`)]);
  let filtered = [];
  function draw() {
    const terms = normalize(search.value.trim()).split(/\s+/).filter(Boolean);
    filtered = index.filter(([row, text]) => terms.every(term => text.includes(term)) &&
      (!country.value || row.country_codes.split('|').includes(country.value)) &&
      (!status.value || status.value === row.status)).map(([row]) => row);
    show(filtered);
    byId('source-count').textContent = `${count(filtered.length)} of ${count(rows.length)} sources · Dataset v${release.version}`;
    byId('source-download').disabled = !filtered.length;
  }
  search.addEventListener('input', draw);
  country.addEventListener('change', draw);
  status.addEventListener('change', draw);
  byId('source-filters').addEventListener('submit', event => event.preventDefault());
  byId('source-reset').addEventListener('click', () => { search.value = country.value = status.value = ''; draw(); search.focus(); });
  byId('source-download').addEventListener('click', () => downloadCSV(filtered, `source-catalog-v${release.version}.csv`));
  for (const row of rows.filter(row => row.license)) {
    const item = element('li');
    item.append(link(row.source_url, row.title), document.createTextNode(' · '), link(row.license_url, row.license), element('span', row.attribution, 'subline'));
    byId('license-list').append(item);
  }
  draw();
} catch (error) {
  console.error(error);
  byId('source-count').textContent = 'The catalog could not load. The full CSV remains linked in the reuse section.';
  byId('source-download').disabled = true;
}
