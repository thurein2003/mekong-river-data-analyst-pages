import {element, fetchFile} from './common.js';
import {t} from './language.js';

const flowStyle = {color: '#087b86', opacity: .78, weight: 2.15};
const selectedStyle = {color: '#064f62', opacity: 1, weight: 4};

function reachRow(feature) {
  const p = feature.properties;
  return {
    id: `reach-${p.id}`,
    kind: 'direction',
    name: p.river || `${t('atlas-reach')} ${p.id}`,
    river: p.river,
    evidence: p.evidence_status,
    context: t(p.direction ? 'atlas-reach-oriented' : 'atlas-reach-unoriented'),
    sourceUrl: p.source_url,
    sourceLocator: p.source_locator,
  };
}

// The reference line orientation was checked against the published downstream endpoints.
function arrowAt(layer, bounds) {
  const path = layer.getLatLngs();
  const middle = Math.floor(path.length / 2);
  const visible = index => {
    if (index < 1 || index >= path.length) return false;
    return bounds.contains([(path[index - 1].lat + path[index].lat) / 2, (path[index - 1].lng + path[index].lng) / 2]);
  };
  let index = middle;
  for (let offset = 0; offset < path.length && !visible(index); offset++) {
    index = offset % 2 === 0 ? middle + offset / 2 : middle - (offset + 1) / 2;
  }
  if (!visible(index)) return null;
  const previous = path[index - 1], following = path[index];
  const degrees = Math.atan2(previous.lat - following.lat, (following.lng - previous.lng) * Math.cos(following.lat * Math.PI / 180)) * 180 / Math.PI;
  const mark = L.divIcon({
    className: 'atlas-flow-arrow', iconSize: [14, 14], iconAnchor: [7, 7],
    html: `<span style="transform: rotate(${degrees}deg)" aria-hidden="true">›</span>`,
  });
  return L.marker([(previous.lat + following.lat) / 2, (previous.lng + following.lng) / 2], {
    icon: mark, interactive: false, keyboard: false, pane: 'overlayPane',
  });
}

export function riverNetwork(map, callbacks) {
  const group = L.featureGroup();
  const arrows = L.layerGroup().addTo(group);
  const trace = L.featureGroup();
  const styles = new Map();
  const reaches = new Map();
  let input;
  let linked = {};
  let on = false;

  function updateArrows() {
    if (!on || !reaches.size) return;
    arrows.clearLayers();
    if (map.getZoom() < 8) return;
    const bounds = map.getBounds();
    for (const [id, feature] of reaches) {
      if (!feature.properties.direction || !bounds.intersects(styles.get(id).getBounds())) continue;
      const arrow = arrowAt(styles.get(id), bounds);
      if (arrow) arrows.addLayer(arrow);
    }
  }

  async function prepare() {
    const source = await fetchFile('data/atlas-network.geojson').then(response => response.json());
    linked = {...source.stationLinks, ...source.facilityLinks};
    const lines = L.geoJSON(source, {
      style: flowStyle,
      onEachFeature(feature, layer) {
        const p = feature.properties;
        reaches.set(p.id, feature);
        styles.set(p.id, layer);
        layer.on('click', () => callbacks.open(reachRow(feature)));
        layer.bindTooltip(element('span', p.river || p.id));
        callbacks.add(reachRow(feature), layer);
      },
    }).addTo(group);
    lines.bringToBack();
    const incoming = new Map();
    for (const {properties: p} of source.features) {
      for (const target of p.routeNextIds) {
        if (!incoming.has(target)) incoming.set(target, []);
        incoming.get(target).push(p.id);
      }
    }
    for (const {properties: p} of source.features) {
      const downstream = p.routeNextIds.map(id => ({id: `reach-${id}`, direction: 'downstream', source_url: p.source_url}));
      const upstream = (incoming.get(p.id) || []).map(id => ({id: `reach-${id}`, direction: 'upstream', source_url: p.source_url}));
      if (downstream.length || upstream.length) callbacks.routes[`reach-${p.id}`] = [...downstream, ...upstream];
    }
  }

  map.on('moveend zoomend', updateArrows);
  return {
    async visible(show) {
      on = show;
      if (!on) {
        map.removeLayer(group);
        map.removeLayer(trace);
        return;
      }
      try {
        await (input ??= prepare().catch(error => {input = undefined; throw error;}));
        if (!on) return;
        group.addTo(map);
        updateArrows();
      } catch (error) {
        console.error(error);
        callbacks.error();
      }
    },
    draw(row, route = []) {
      trace.clearLayers();
      map.removeLayer(trace);
      if (!on || !row) return;
      const id = linked[row.id]?.reachId || (row.id.startsWith('reach-') ? row.id.slice(6) : '');
      if (!reaches.has(id)) return;
      const traceIds = new Set([id, ...route.flatMap(entry => entry.path || [])]);
      for (const reach of traceIds) {
        if (reaches.has(reach)) L.geoJSON(reaches.get(reach), {style: selectedStyle, interactive: false}).addTo(trace);
      }
      trace.addTo(map);
    },
  };
}
