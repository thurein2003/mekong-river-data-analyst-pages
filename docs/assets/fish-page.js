import {byId, count, countries, element, link, options} from './common.js';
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
  profile.href = speciesHref(row.id);
  profile.setAttribute('aria-label', `${t('Open profile')} · ${row.scientific}`);
  item.append(main, profile);
  return item;
}

async function catalog() {
  const {release, index} = await loadSpecies();
  const list = [...index.values()];
  list.sort((a, b) => Number(Boolean(photoPath(b.photo))) - Number(Boolean(photoPath(a.photo))) ||
    Number(Boolean(b.profile)) - Number(Boolean(a.profile)) || a.scientific.localeCompare(b.scientific));
  const query = byId('species-query'), country = byId('species-country');
  const pageSize = 20;
  let page = 0;
  function labels() {
    options(country, Object.entries(countries).filter(([key]) => list.some(row => row.countries.includes(key))), {all: 'All countries'});
  }
  labels();
  const state = new URLSearchParams(location.search);
  if (state.get('q')) query.value = state.get('q');
  if ([...country.options].some(option => option.value === state.get('country'))) country.value = state.get('country');
  function draw() {
    const words = normalizeSpecies(query.value).trim().split(/\s+/).filter(Boolean);
    const selected = list.filter(row => (!country.value || row.countries.includes(country.value)) && words.every(word => row.search.includes(word)));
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
    url.searchParams.delete('q');
    url.searchParams.delete('country');
    if (query.value.trim()) url.searchParams.set('q', query.value.trim());
    if (country.value) url.searchParams.set('country', country.value);
    history.replaceState(null, '', url);
    draw();
  }
  query.addEventListener('input', filter);
  country.addEventListener('change', filter);
  byId('species-filters').addEventListener('submit', event => {event.preventDefault(); filter();});
  document.addEventListener('mekong-language', () => {labels(); draw();});
  draw();
}

catalog().catch(error => {
  console.error(error);
  byId('species-count').textContent = t('The species catalog could not load.');
  byId('species-list').append(link(new URL('data/species-inventory.csv', location.href).href, t('Open the inventory CSV')));
});
