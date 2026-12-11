import {atlasKinds} from './atlas-visual.js';
import {byId, count, countries, fetchFile, tablePanel} from './common.js';
import {t} from './language.js';

try {
  const manifest = await fetchFile('data/atlas-release.json').then(response => response.json());
  const countriesOfInterest = ['MM', 'TH', 'CN', 'LA', 'KH', 'VN'];
  const rows = countriesOfInterest.map(code => ({code, ...manifest.countries[code]}));
  const show = tablePanel(byId('atlas-coverage-table'), document.createElement('div'), [
    ['Country', row => t(countries[row.code])],
    ...Object.entries(atlasKinds).map(([kind, title]) => [title, row => row[kind] ? count(row[kind]) : '—']),
  ]);
  function render() {
    byId('atlas-coverage-version').textContent = `Atlas v${manifest.version} · ${manifest.published_date} · ${t('Dataset')} v${manifest.monitoring_version}`;
    byId('atlas-tally').textContent = `${count(manifest.features)} ${t('Location records')} · ${count(manifest.positioned)} ${t('with map positions')} · ${count(manifest.river_reaches)} ${t('atlas-reach')}`;
    show(rows);
  }
  render();
  document.addEventListener('mekong-language', render);
} catch (error) {
  console.error(error);
  byId('atlas-tally').textContent = t('atlas-limited');
}
