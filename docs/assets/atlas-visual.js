export const atlasKinds = {
  station: 'Monitoring stations', fish: 'Documented fish observations', specimen: 'Specimen locations',
  dam: 'atlas-dam', reservoir: 'atlas-reservoir', mine: 'atlas-mine', industry: 'atlas-industry',
  incident: 'atlas-incident', infrastructure: 'atlas-infrastructure', protected: 'atlas-protected',
  agriculture: 'atlas-agriculture', dredging: 'wq-dredging', waste: 'wq-waste', evidence: 'wq-evidence', aquaculture: 'wq-aquaculture'
};

const glyphs = {
  aquaculture: 'M3 8h18v12H3V8Zm4 6c3-3 6-3 9 0-3 3-6 3-9 0Zm9 0 2-2v4l-2-2',
  sediment: 'M3 8h18M3 12h18M3 16h18M6 20h12M8 4h8',
  dredging: 'M3 19h18M4 15h12l4-4h-6V5h-3L7 12H4v3Z',
  waste: 'M6 7h12l-1 13H7L6 7Zm3 0V4h6v3M4 7h16m-10 3v7m4-7v7',
  gold: 'm4 12 3-5h10l3 5-2 5H6l-2-5Z',
  rareEarth: 'm12 3 7 5v8l-7 5-7-5V8l7-5Zm0 0v18m-7-13 7 5 7-5',
  station: 'M12 3 7 11a6 6 0 1 0 10 0l-5-8ZM9 15a3 3 0 0 0 3 3',
  fish: 'M3 12c4-5 10-5 14 0-4 5-10 5-14 0Zm14 0 4-3v6l-4-3ZM7 11h.1',
  specimen: 'M4 12h16M7 8v8m5-10v12m5-10v8',
  dam: 'M3 6h18M6 6l1 10h10l1-10M10 8v6m4-6v6M3 20h18',
  reservoir: 'M3 9c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 6 2M3 15c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 6 2',
  mine: 'm5 20 11-14M7 6c5-4 11-3 14 2-4-2-7-2-10 1L7 6Z',
  industry: 'M3 20V9l6 3V8l6 4V4h4l2 16H3Zm4-4h1m3 0h1m3 0h1',
  incident: 'M12 4 3 20h18L12 4Zm0 6v4m0 3h.01',
  infrastructure: 'M3 7h18M5 17V7m14 10V7M5 15l7-5 7 5M3 19h18',
  protected: 'M12 3 5 6v5c0 4 2 7 7 10 5-3 7-6 7-10V6l-7-3Zm-3 9 2 2 4-5',
  basin: 'm8 4-3 3m-1 3 1 4m1 3 3 3m3 0 4-1m3-2 1-4m0-3-3-4m-3-1-3-1',
  river: 'M8 3c-7 6 8 8 8 13 0 2-2 4-4 5M20 4c0 4-6 5-8 7',
  direction: 'M5 12h14m-6-6 6 6-6 6',
  place: 'M4 20h16m-14 0v-8l6-5 6 5v8m-8 0v-5h4v5',
};
glyphs.wastewater = glyphs.sediment;
glyphs.pleco = glyphs.fish;
glyphs.species = glyphs.specimen;

export function symbol(kind) {
  const path = glyphs[kind];
  return path ? `<span class="atlas-icon ${kind}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg></span>` : '';
}

export function markerIcon(kind) {
  return L.divIcon({className: 'record-map-icon', html: symbol(kind), iconSize: [29, 29], iconAnchor: [14, 14]});
}

export function locationName(row) {
  return row.stationCode && !row.name.includes(row.stationCode) ? `${row.stationCode} · ${row.name}` : row.name;
}

export function recordSymbol(row) {
  if (row.kind === 'station' && row.properties?.sample_matrices?.split('|').includes('sediment')) return 'sediment';
  const subtype = row.properties?.subtype;
  if (row.kind === 'mine' && subtype === 'Gold') return 'gold';
  if (row.kind === 'mine' && subtype === 'Rare Earth') return 'rareEarth';
  return row.kind;
}
