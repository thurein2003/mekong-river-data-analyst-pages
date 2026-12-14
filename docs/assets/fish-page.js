import {byId, count, countries, element, fetchFile, link, options, parseCSV, recordsFor, releaseInfo} from './common.js';
import {showFailure, startFish} from './charts.js';
import {t} from './language.js';
import {loadSpecies, normalizeSpecies, photoPath, speciesHref} from './species-data.js';

function speciesCard(row) {
  const item = element('article', null, 'species-entry');
  const path = photoPath(row.photo);
  if (path) {
    const image = element('img', null, 'species-thumb');
    image.loading = 'lazy';
    image.decoding = 'async';
    image.src = path;
    image.alt = row.photo.alt || row.scientific;
    item.append(image);
  } else item.classList.add('without-photo');

  const main = element('div');
  const title = element('h3', row.common || null);
  if (!row.common) title.append(element('i', row.scientific));
  main.append(title);
  if (row.common) {
    const scientific = element('p', null, 'species-scientific');
    scientific.append(element('i', row.scientific));
    main.append(scientific);
  }
  const habitat = row.habitat || [row.fishbase?.habitat_types.replaceAll('|', ', '), row.fishbase?.position].filter(Boolean).join(' · ');
  if (habitat) main.append(element('p', habitat.length > 185 ? `${habitat.slice(0, 177).trimEnd()}…` : habitat));
  const where = row.countries.length ? row.countries.map(code => t(countries[code])).join(' · ') : t(row.region);
  const conservation = row.profile?.conservation?.status || row.inventory[0]?.conservation_status;
  const qualifier = /^[OH]/.test(row.nameStatus) ? t(row.nameStatus) : '';
  main.append(element('p', [where, qualifier, conservation ? `${t(row.profile?.conservation ? 'Assessment' : 'Checklist assessment')}: ${conservation}` : ''].filter(Boolean).join(' · '), 'species-meta'));
  const profile = element('a', t('Open profile'));
  profile.href = row.featureHref || speciesHref(row.id);
  profile.setAttribute('aria-label', `${t('Open profile')} · ${row.scientific}`);
  item.append(main, profile);
  return item;
}

const filterOptions = {
  origin: [['native', 'pleco-native-origin'], ['non-native', 'pleco-non-native'], ['unknown', 'Unknown']],
  invasion: [['invasive', 'pleco-invasive'], ['introduced', 'pleco-introduced-status'], ['unknown', 'Unknown']],
  ecology: [['beneficial', 'pleco-beneficial'], ['harmful', 'pleco-harmful'], ['mixed', 'pleco-mixed'], ['unknown', 'pleco-insufficient']],
  livelihood: [['supports', 'pleco-supports'], ['negative', 'pleco-negative'], ['mixed', 'pleco-mixed'], ['unknown', 'Unknown']],
  consumption: [['common', 'pleco-common-use'], ['uncommon', 'pleco-uncommon-use'], ['restricted', 'pleco-restricted'], ['unknown', 'Unknown']],
  size: [['small', 'pleco-small'], ['medium', 'pleco-medium'], ['large', 'pleco-large'], ['unknown', 'Unknown']],
};
const sortOptions = [['reviewed', 'pleco-sorted-review'], ['name', 'pleco-sorted-name'], ['length', 'pleco-sorted-length']];
const localAliasIds = new Set(['pterygoplichthys-disjunctivus', 'pterygoplichthys-pardalis', 'hypostomus-plecostomus']);
const plecoNames = 'suckermouth catfish pleco စုပ်ခွက်ငါး မြွေပွေးငါးခူ မှန်ကပ်ငါး သန့်ရှင်းရေးငါး ချီးစားငါး လေယာဉ်ပျံငါး ปลาซัคเกอร์ 清道夫鱼';

async function supplemental(file) {
  try {
    return parseCSV(await (await fetchFile(`data/${file}.csv`)).text());
  } catch (error) {
    console.error(error);
    return [];
  }
}

function length(row) {
  const fb = row.fishbase || {};
  const sizes = [
    [fb.max_length_cm, fb.max_length_type], [fb.max_female_length_cm, fb.max_female_length_type],
    [row.curatedTL, 'TL'],
  ];
  return Math.max(0, ...sizes.filter(([value, basis]) => basis === 'TL' && Number(value) > 0).map(([value]) => Number(value)));
}

function facet(row, key, country) {
  if (key === 'size') return row.tl > 50 ? 'large' : row.tl >= 20 ? 'medium' : row.tl > 0 ? 'small' : 'unknown';
  const review = row.context.filter(r => r.field === key && (!country || r.country_code === country));
  const values = new Set(review.map(r => r.value));
  if (key === 'origin') {
    for (const source of row.locations || []) {
      if (country && source.country_code !== country) continue;
      const value = normalizeSpecies(source.origin);
      if (value === 'native') values.add('native');
      if (['introduced', 'non-native', 'nonnative'].includes(value)) values.add('non-native');
    }
    return values.size ? [...values] : ['unknown'];
  }
  if (['ecology', 'livelihood'].includes(key) && values.size > 1) return 'mixed';
  if (values.size === 1) return [...values][0];
  return 'unknown';
}

async function catalog() {
  const [{release, index}, review, additions, aliases, names] = await Promise.all([
    loadSpecies(), supplemental('loricariid-catalog-evidence'), supplemental('loricariid-taxa'),
    supplemental('species-historical-names'), supplemental('species-local-names'),
  ]);
  const additionalSearch = new Map();
  for (const row of [...aliases, ...names]) {
    const id = row.species_id;
    const name = row.name || row.historical_name || row.name_as_reported || row.synonym;
    if (!id || !name) continue;
    additionalSearch.set(id, `${additionalSearch.get(id) || ''} ${name}`);
  }
  const context = new Map();
  for (const row of review) {
    if (!context.has(row.species_id)) context.set(row.species_id, []);
    context.get(row.species_id).push(row);
  }
  for (const row of additions) {
    if (index.has(row.taxon_id) || row.catalog_eligible !== 'yes') continue;
    index.set(row.taxon_id, {
      id: row.taxon_id, scientific: row.scientific_name, common: row.common_name,
      inventory: [], locations: [], names: [], countries: [], nameStatus: 'Published taxon profile',
      region: 'Mekong–Lancang basin', featureHref: '#pleco-identification', curatedTL: row.max_total_length_cm,
      search: normalizeSpecies([row.scientific_name, row.common_name, row.synonyms].join(' ')),
    });
  }
  const list = [...index.values()];
  for (const row of list) {
    row.context = context.get(row.id) || [];
    row.tl = length(row);
    row.countries = [...new Set([...row.countries, ...row.context.map(item => item.country_code).filter(Boolean)])];
    row.search = normalizeSpecies([row.search, additionalSearch.get(row.id), localAliasIds.has(row.id) ? plecoNames : ''].join(' '));
  }
  const query = byId('species-query'), country = byId('species-country'), sort = byId('species-sort');
  const filters = Object.fromEntries(Object.keys(filterOptions).map(key => [key, byId(`species-${key}`)]));
  const form = byId('species-filters');
  const pageSize = 20;
  let page = 0;
  function labels() {
    options(country, Object.entries(countries), {all: 'All countries'});
    options(sort, sortOptions, {all: null});
    for (const [key, control] of Object.entries(filters)) options(control, filterOptions[key], {all: 'All'});
  }
  labels();
  const state = new URLSearchParams(location.search);
  if (state.get('q')) query.value = state.get('q');
  const controls = {country, sort, ...filters};
  for (const [key, control] of Object.entries(controls)) {
    if ([...control.options].some(option => option.value === state.get(key))) control.value = state.get(key);
  }
  function matches(row, key, filter) {
    if (!filter) return true;
    const seen = facet(row, key, country.value);
    return Array.isArray(seen) ? seen.includes(filter) : seen === filter;
  }
  function draw() {
    const words = normalizeSpecies(query.value).trim().split(/\s+/).filter(Boolean);
    const selected = list.filter(row => (!country.value || row.countries.includes(country.value)) &&
      words.every(word => row.search.includes(word)) && Object.entries(filters).every(([key, control]) => matches(row, key, control.value)));
    selected.sort((a, b) => {
      if (sort.value === 'length' && b.tl !== a.tl) return b.tl - a.tl;
      if (sort.value === 'reviewed') {
        const reviewed = Number(Boolean(photoPath(b.photo))) - Number(Boolean(photoPath(a.photo))) ||
          Number(Boolean(b.profile)) - Number(Boolean(a.profile));
        if (reviewed) return reviewed;
      }
      return a.scientific.localeCompare(b.scientific);
    });
    const pages = Math.ceil(selected.length / pageSize);
    page = Math.max(0, Math.min(page, pages - 1));
    byId('species-count').textContent = `${count(selected.length)} ${t('of')} ${count(list.length)} ${t('taxon entries')} · ${t('Catalog')} v${release.version}`;
    const visible = selected.slice(page * pageSize, (page + 1) * pageSize);
    byId('species-list').replaceChildren(...(visible.length ? visible.map(speciesCard) : [element('p', t('No species match this search.'), 'empty')]));
    const pager = byId('species-pagination');
    pager.replaceChildren();
    if (pages < 2) return;
    for (const [text, next, disabled] of [['Previous', page - 1, page === 0], ['Next', page + 1, page === pages - 1]]) {
      const button = element('button', t(text), 'button');
      button.type = 'button';
      button.disabled = disabled;
      button.addEventListener('click', () => {
        page = next;
        draw();
        byId('species-count').setAttribute('tabindex', '-1');
        byId('species-count').focus();
      });
      if (text === 'Next') pager.append(element('span', `${t('Page')} ${count(page + 1)} ${t('of')} ${count(pages)}`));
      pager.append(button);
    }
  }
  function filter() {
    page = 0;
    const url = new URL(location.href);
    for (const key of ['q', ...Object.keys(controls)]) url.searchParams.delete(key);
    if (query.value.trim()) url.searchParams.set('q', query.value.trim());
    for (const [key, control] of Object.entries(controls)) if (control.value && control.value !== 'reviewed') url.searchParams.set(key, control.value);
    history.replaceState(null, '', url);
    draw();
  }
  form.addEventListener('input', filter);
  form.addEventListener('submit', event => {event.preventDefault(); filter();});
  form.addEventListener('reset', event => {
    event.preventDefault();
    query.value = '';
    for (const control of Object.values(controls)) control.selectedIndex = 0;
    filter();
    query.focus();
  });
  document.addEventListener('mekong-language', () => {labels(); draw();});
  draw();
}

catalog().catch(error => {
  console.error(error);
  byId('species-count').textContent = t('The species catalog could not load.');
  byId('species-list').append(link(new URL('data/species-inventory.csv', location.href).href, t('Open the inventory CSV')));
});

releaseInfo().then(async release => startFish(await recordsFor(release, 'fish'), release)).catch(error => {
  console.error(error);
  showFailure('fish');
});
