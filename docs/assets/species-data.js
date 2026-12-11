import {countries, fetchFile, parseCSV} from './common.js';

export const normalizeSpecies = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase();
export const speciesHref = id => `species.html?id=${encodeURIComponent(id)}`;
const order = ['MM', 'TH', 'CN', 'LA', 'KH', 'VN'];

export function countryCodes(input) {
  return [...new Set(String(input ?? '').toUpperCase().split(/[;|,\s]+/).filter(code => Object.hasOwn(countries, code)))]
    .sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

export function photoPath(photo) {
  return /^assets\/(?:species\/[a-z0-9_.-]+|bagarius-vegrandis-reference\.webp)$/.test(photo?.src || '') ? photo.src : '';
}

async function json(file) {
  return (await fetchFile(`data/${file}`)).json();
}
async function csv(file) {
  return parseCSV(await (await fetchFile(`data/${file}`)).text());
}

let catalogRequest;
export function loadSpecies() {
  catalogRequest ??= fetchSpecies();
  return catalogRequest;
}

async function fetchSpecies() {
  const release = await json('species-release.json');
  const [inventory, profiles, imagery, locationData, rangeData, fishbaseRows, fishbaseNames] = await Promise.all([
    csv('species-inventory.csv'), json('species-profiles.json'), json('species-images.json'), csv('species-distribution.csv'), csv('species-ranges.csv'),
    csv('species-fishbase.csv'), csv('species-fishbase-names.csv'),
  ]);
  const index = new Map();
  const fishbase = new Map(fishbaseRows.map(row => [row.species_id, row]));
  const localNames = new Map();
  for (const name of fishbaseNames) {
    if (!localNames.has(name.species_id)) localNames.set(name.species_id, []);
    localNames.get(name.species_id).push({name: name.name, country: name.country_code, language: name.language,
      source: name.source_url, sourceRef: name.fishbase_ref_no, provider: 'FishBase'});
  }
  const locations = new Map();
  const ranges = new Map();
  for (const row of rangeData) {
    if (!ranges.has(row.species_id)) ranges.set(row.species_id, []);
    ranges.get(row.species_id).push(row);
  }
  for (const row of locationData) {
    if (!locations.has(row.species_id)) locations.set(row.species_id, []);
    locations.get(row.species_id).push(row);
  }
  for (const source of inventory) {
    const id = source.species_id;
    if (!id) continue;
    if (!index.has(id)) index.set(id, {id, inventory: []});
    index.get(id).inventory.push(source);
  }
  for (const [id, entry] of Object.entries(profiles)) {
    if (!index.has(id)) index.set(id, {id, inventory: []});
    index.get(id).profile = entry;
  }
  for (const row of index.values()) {
    const p = row.profile || {};
    const first = row.inventory[0] || {};
    row.scientific = p.scientificName || first.scientific_name;
    row.fishbase = fishbase.get(row.id);
    row.common = p.commonName || row.inventory.find(source => source.english_common_name)?.english_common_name || row.fishbase?.common_name || '';
    const names = new Map();
    for (const name of [...p.names || [], ...localNames.get(row.id) || []]) {
      const key = `${name.country}:${normalizeSpecies(name.name)}`;
      if (!names.has(key)) names.set(key, name);
    }
    row.names = [...names.values()];
    row.family = p.family || first.family || '';
    row.order = p.order || first.order || '';
    row.habitat = p.habitat || row.inventory.find(source => source.habitat)?.habitat || '';
    row.region = first.basin_region || 'Mekong–Lancang basin';
    row.photo = imagery[row.id];
    row.locations = locations.get(row.id) || [];
    row.ranges = ranges.get(row.id) || [];
    row.nameStatus = first.verification_status || 'Published taxon profile';
    row.countries = countryCodes([...row.inventory.map(source => source.country_codes), ...row.locations.map(location => location.country_code)].join(';'));
    row.search = normalizeSpecies([
      row.scientific, row.common, row.family,
      ...row.names.map(name => name.name),
      ...(p.synonyms || []).map(name => name.name),
    ].filter(Boolean).join(' '));
  }
  if (inventory.length !== release.checklist_rows || locationData.length !== release.distribution_records || rangeData.length !== release.modeled_region_links || index.size !== release.species_count) throw new Error('Species row count does not match the catalog release');
  return {release, index};
}
