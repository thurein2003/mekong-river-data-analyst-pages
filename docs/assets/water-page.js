import {mapLink, readAtlas, riverKey, stationID} from './atlas-data.js';
import {locationName} from './atlas-visual.js';
import {byId, countries, count, element, fetchFile, options, releaseInfo} from './common.js';
import {parameterLabel, waterWindow} from './charts.js';
import {t} from './language.js';
import {startWaterDashboard} from './water-dashboard.js';
import {showPressures} from './water-pressures.js';

const state = new URLSearchParams(location.search);
const country = byId('wq-country'), river = byId('wq-river'), station = byId('wq-site');
const analytics = byId('water-analytics');
const stationLink = byId('wq-on-map');

showPressures();
try {
  const [release, {records, atlas, routes, water, version}, supplement] = await Promise.all([
    releaseInfo(), readAtlas(), fetchFile('data/water-release.json').then(response => response.json()).catch(() => ({})),
  ]);
  if (version !== release.version) throw new Error('Atlas and monitoring release versions disagree');
  const sites = records.filter(row => row.kind === 'station');
  const siteByID = new Map(sites.map(row => [stationID(row), row]));
  let selected = records.find(row => row.id === state.get('feature')) || siteByID.get(state.get('feature'));

  function labels() {
    options(country, Object.entries(countries), {all: 'All countries'});
    const sitePool = sites.filter(row => !country.value || row.country === country.value);
    const waterways = new Map(sitePool.filter(row => row.river).map(row => [
      riverKey(row.river), riverKey(row.river) === 'mekong' ? 'Mekong / Lancang' : row.river,
    ]));
    options(river, [...waterways].sort((a, b) => a[1].localeCompare(b[1])), {all: 'atlas-all-rivers'});
    options(station, sitePool.filter(row => !river.value || riverKey(row.river) === river.value)
      .map(row => [stationID(row), locationName(row)]).sort((a, b) => a[1].localeCompare(b[1])), {all: 'All stations'});
    station.value = selected?.kind === 'station' && sitePool.includes(selected) ? stationID(selected) : '';
  }

  function locationChanged() {
    labels();
    stationLink.hidden = !selected;
    stationLink.href = mapLink(selected?.id);
    const url = new URL(location.href);
    if (selected) url.searchParams.set('feature', selected.id);
    else url.searchParams.delete('feature');
    url.searchParams.delete('view');
    url.searchParams.delete('measure');
    url.searchParams.delete('matrix');
    history.replaceState(null, '', url);
    analytics.dispatchEvent(new Event('water-location'));
  }

  for (const input of [country, river]) input.addEventListener('change', () => {
    selected = null;
    locationChanged();
  });
  station.addEventListener('change', () => {
    selected = siteByID.get(station.value);
    locationChanged();
  });
  labels();
  stationLink.hidden = !selected;
  stationLink.href = mapLink(selected?.id);

  function inventory(rows) {
    const indicator = byId('water-inventory');
    const windows = rows.flatMap(waterWindow).filter(Boolean).sort();
    const parameters = [...new Set(rows.map(row => row.analyte_normalized))].filter(Boolean);
    const values = [
      [count(rows.length), 'Records'], [count(new Set(rows.map(row => row.site_id).filter(Boolean)).size), 'Monitoring stations'],
      [windows.length ? windows[0].slice(0, 4) + '–' + windows.at(-1).slice(0, 4) : '—', 'water-sampling-years'],
      [[...new Set(rows.map(row => row.location_country_code))].map(code => t(countries[code] || code)).join(' · '), 'Coverage'],
    ];
    indicator.replaceChildren(...values.map(([value, title]) => {
      const group = element('div');
      group.append(element('dt', t(title)), element('dd', value));
      return group;
    }));
    byId('water-parameters').textContent = parameters.map(parameterLabel).sort().join(' · ');
    byId('water-release-label').textContent = [t('Dataset') + ' v' + release.version, water.version && t('wq-extension') + ' v' + water.version, supplement.reviewed_on || release.release_date].filter(Boolean).join(' · ');
  }
  document.addEventListener('mekong-language', labels);
  startWaterDashboard({
    release, records, atlasVersion: atlas.atlas_version, extensionVersion: water.version, riverKey,
    scope: () => ({country: country.value, river: river.value, selected, routes: routes[selected?.id] || []}),
    onScope: listener => analytics.addEventListener('water-location', listener),
    clear: () => {
      country.value = river.value = '';
      selected = null;
      locationChanged();
    },
    initial: {view: state.get('view'), measure: state.get('measure'), matrix: state.get('matrix')},
    onData: rows => {
      inventory(rows);
      document.addEventListener('mekong-language', () => inventory(rows));
    },
  });
} catch (error) {
  console.error(error);
  for (const id of ['water-release-label', 'wq-context', 'activity-context']) byId(id).textContent = t('wq-load-error');
}
