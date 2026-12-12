import {byId, element} from './common.js';
import {t} from './language.js';

const controls = [...document.querySelectorAll('[data-map-view]')];
const atlas = byId('environmental-map'), nature = byId('global-nature-watch');
const mapState = btoa(JSON.stringify({
  center: {lat: 16.774035200068976, lng: 101.5070734209552},
  zoom: 6.343565627053029,
  canBound: false,
}));
const query = new URLSearchParams({map: mapState});
const natureURL = 'https://www.globalnaturewatch.org/map/?' + query;
byId('gnw-open').href = natureURL;

let frame, atlasModule;

function show(view) {
  const isNature = view === 'nature';
  atlas.hidden = isNature;
  nature.hidden = !isNature;
  for (const control of controls) control.setAttribute('aria-pressed', String(control.dataset.mapView === view));
  if (isNature) {
    if (frame) return;
    frame = element('iframe');
    frame.title = t('atlas-gnw-title');
    frame.src = natureURL;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allowFullscreen = true;
    byId('gnw-embed').append(frame);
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
document.addEventListener('mekong-language', () => {if (frame) frame.title = t('atlas-gnw-title');});
show(new URLSearchParams(location.search).get('view') === 'nature' ? 'nature' : 'atlas');
