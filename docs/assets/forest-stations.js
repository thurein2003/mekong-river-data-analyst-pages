import {positioned, waterLink} from './atlas-data.js';
import {locationName, markerIcon} from './atlas-visual.js';
import {byId, countryLabel, element, fetchFile, link} from './common.js';
import {t} from './language.js';

function withinExtent({lat, lon}, rings) {
  // Match the even-odd rule used for the forest map's geographic mask.
  let inside = false;
  for (const ring of rings) {
    for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
      const [y1, x1] = ring[previous], [y2, x2] = ring[index];
      if ((y1 > lat) !== (y2 > lat) && lon < x1 + (x2 - x1) * (lat - y1) / (y2 - y1)) inside = !inside;
    }
  }
  return inside;
}

function stationPopup(row) {
  const popup = element('div', null, 'gnw-station-popup');
  const place = [row.river, countryLabel(row.country || '')].filter(Boolean).join(' · ');
  const date = row.date || [row.startDate, row.endDate].filter(Boolean).join(' – ');
  popup.append(element('strong', locationName(row)), element('p', place));
  if (row.summary) {
    const details = [row.summary, date, row.evidence].filter(Boolean).join(' · ');
    popup.append(element('p', details));
  }
  const links = element('div', null, 'gnw-station-links');
  const measurements = element('a', t('wq-view-analytics'));
  measurements.href = waterLink(row.siteId || row.id, '', row.analyte, row.matrix);
  links.append(measurements, link(row.sourceUrl, t('View source records')));
  if (row.sourceLocator) popup.append(element('p', row.sourceLocator));
  popup.append(links);
  return popup;
}

export function addForestStations(map, scope, masks) {
  const toggle = byId('gnw-stations'), legend = byId('gnw-station-key'), status = byId('gnw-stations-status');
  const group = L.markerClusterGroup({showCoverageOnHover: false, maxClusterRadius: 38, animate: false,
    iconCreateFunction: cluster => L.divIcon({className: 'map-cluster station', html: String(cluster.getChildCount()), iconSize: [32, 32]}),
  });
  let request;
  function message(key) {
    status.textContent = t(key);
    status.dataset.i18n = key;
    status.hidden = false;
  }

  async function update() {
    legend.hidden = true;
    status.hidden = true;
    if (!toggle.checked) {
      group.remove();
      return;
    }
    if (!request) {
      message('atlas-forest-stations-loading');
      request = fetchFile('data/map-records.json').then(response => response.json()).then(({records}) => (
        records.filter(row => row.kind === 'station' && row.coordinateType === 'station-point' && positioned(row))
          .map(row => {
            const marker = L.marker([row.lat, row.lon], {icon: markerIcon('station'), alt: locationName(row), title: locationName(row)});
            marker.bindPopup(() => stationPopup(row), {maxWidth: 270});
            return {row, marker};
          })
      ));
    }
    try {
      const stations = await request;
      if (!toggle.checked) return;
      const markers = stations.filter(({row}) => withinExtent(row, masks[scope.value])).map(({marker}) => marker);
      status.hidden = true;
      legend.hidden = markers.length === 0;
      group.clearLayers().addLayers(markers).addTo(map);
      if (!markers.length) message('atlas-forest-stations-empty');
    } catch (error) {
      console.error(error);
      request = undefined;
      if (toggle.checked) message('atlas-forest-stations-error');
    }
  }

  toggle.addEventListener('change', update);
  scope.addEventListener('change', update);
  if (toggle.checked) update();
}
