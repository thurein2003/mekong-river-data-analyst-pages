import {atlasKinds} from './atlas-visual.js';
import {byId, count, countries, fetchFile, tablePanel} from './common.js';
import {t} from './language.js';

try {
  const [manifest, water, integration] = await Promise.all([
    fetchFile('data/atlas-release.json').then(response => response.json()),
    fetchFile('data/water-release.json').then(response => response.json()).catch(() => null),
    fetchFile('data/atlas-integration-release.json').then(response => response.json()).catch(() => null),
  ]);
  const countriesOfInterest = ['MM', 'TH', 'CN', 'LA', 'KH', 'VN'];
  const rows = countriesOfInterest.map(code => ({code, ...manifest.countries[code]}));
  const show = tablePanel(byId('atlas-coverage-table'), document.createElement('div'), [
    ['Country', row => t(countries[row.code])],
    ...(integration ? [['atlas-places', row => count(integration.places_by_country[row.code] || 0)]] : []),
    ...Object.entries(atlasKinds).filter(([kind]) => manifest.categories[kind]).map(([kind, title]) => [title, row => row[kind] ? count(row[kind]) : '—']),
  ]);
  const supplementRows = water ? countriesOfInterest.map(code => ({
    code, places: water.location_countries[code] || 0,
    measurements: water.measurement_countries[code] || 0,
    rainfall: water.hydrology_countries[code] || 0,
  })) : [];
  const supplement = tablePanel(byId('wq-supplement-table'), document.createElement('div'), [
    ['Country', row => t(countries[row.code])], ['Location records', row => count(row.places)],
    ['Measurements', row => count(row.measurements)], ['wq-rainfall-value', row => count(row.rainfall)],
  ]);
  function render() {
    byId('atlas-coverage-version').textContent = `Atlas v${integration?.version || manifest.version} · ${integration?.release_date || manifest.published_date} · ${t('Dataset')} v${manifest.monitoring_version}`;
    byId('atlas-tally').textContent = `${count(manifest.features)} ${t('Location records')} · ${count(manifest.positioned)} ${t('with map positions')} · ${count(manifest.river_reaches)} ${t('atlas-reach')}`;
    show(rows);
    byId('wq-supplement-tally').textContent = water
      ? 'v' + water.version + ' · ' + water.reviewed_on + ' · ' + count(water.located_features) + ' ' + t('with map positions')
      : t('wq-load-error');
    if (water) supplement(supplementRows);
  }
  render();
  document.addEventListener('mekong-language', render);
} catch (error) {
  console.error(error);
  byId('atlas-tally').textContent = t('atlas-limited');
}
