import {byId} from './common.js';
import {t} from './language.js';

const controls = [...document.querySelectorAll('[data-map-view]')];
const atlas = byId('environmental-map'), nature = byId('global-nature-watch');

let forestModule, atlasModule;

function show(view) {
  const isNature = view === 'nature';
  atlas.hidden = isNature;
  nature.hidden = !isNature;
  for (const control of controls) control.setAttribute('aria-pressed', String(control.dataset.mapView === view));
  if (isNature) {
    forestModule ??= import('./forest-map.js').then(module => module.startForestMap()).catch(error => {
      console.error(error);
      forestModule = undefined;
      byId('gnw-status').hidden = false;
      byId('gnw-status').setAttribute('data-i18n', 'atlas-forest-unavailable');
      byId('gnw-status').textContent = t('atlas-forest-unavailable');
    });
  } else {
    atlasModule ??= import('./map.js').catch(error => {
      console.error(error);
      atlasModule = undefined;
      atlas.querySelector('.map-sidebar').hidden = false;
      byId('map-report').textContent = t('The map could not load. The geographic data are available below.');
    });
  }
}

for (const control of controls) {
  control.addEventListener('click', () => {
    const view = control.dataset.mapView;
    const url = new URL(location.href);
    if (view === 'nature') url.searchParams.set('view', view);
    else url.searchParams.delete('view');
    history.replaceState(null, '', url);
    show(view);
  });
}
show(new URLSearchParams(location.search).get('view') === 'nature' ? 'nature' : 'atlas');
