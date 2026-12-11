import {byId, count, countries, element, link, options} from './common.js';
import {t} from './language.js';
import {loadSpecies, normalizeSpecies, photoPath, speciesHref} from './species-data.js';

const cases = {
  bumps: {
    title: 'Raised bumps and lesions',
    text: 'The Don Khai report describes raised bumps on the body of a fish caught on 21 April 2026.',
    url: 'https://csite.thaipbs.or.th/newsdetail/54495',
    credit: 'Original Thai PBS C-Site report and photographs',
  },
  redness: {
    title: 'Redness near mouth and fins',
    text: 'A May 2025 fisheries examination at Sob Kham described red bumps near the fins, tail, barbels and mouth.',
    url: 'https://theactive.thaipbs.or.th/news/pollution-20250521-2',
    credit: 'Thai PBS The Active examination report',
  },
  fin: {
    title: 'Fin erosion and a hole',
    text: 'On 24 November 2026, fisheries staff in Hat Kham described fin erosion and a hole on one side of a juvenile fish. The report leaves the fin unspecified.',
    url: 'https://www.tnews.co.th/social/social-news/664416',
    credit: 'Nong Khai field examination report',
  },
};

function drawSchematic() {
  const canvas = byId('observation-drawing');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const fish = new Path2D('M131 148 C166 122 236 102 317 103 C351 79 386 51 403 42 C411 67 423 95 444 103 C532 112 602 140 658 144 C704 129 724 106 751 94 C749 132 739 150 718 161 C744 175 757 195 761 226 C729 215 695 184 655 181 C621 184 591 188 566 191 C546 218 520 228 486 226 C497 210 503 198 504 193 C451 195 394 194 353 190 C318 220 302 227 260 228 C278 207 285 194 284 183 C215 181 175 174 141 167 C118 169 111 157 131 148 Z');
  ctx.fillStyle = '#E2E8F0';
  ctx.fill(fish);
  ctx.strokeStyle = '#64748B';
  ctx.lineWidth = 2.25;
  ctx.stroke(fish);
  for (const path of ['M151 159 C124 173 95 179 64 184','M149 163 C131 181 112 197 84 208','M200 137 C199 158 208 172 225 178','M256 153 C356 144 477 163 616 161']) {
    ctx.stroke(new Path2D(path));
  }
  ctx.beginPath();
  ctx.arc(173, 142, 5, 0, 2 * Math.PI);
  ctx.fillStyle = '#526176';
  ctx.fill();
}

drawSchematic();
const signButtons = [...document.querySelectorAll('[data-sign]')];
let selectedSign = 'bumps';
function showSign(key) {
  selectedSign = key;
  const sign = cases[key];
  byId('sign-title').textContent = t(sign.title);
  byId('sign-text').textContent = t(sign.text);
  byId('sign-source').href = sign.url;
  byId('sign-source').textContent = t(sign.credit);
  for (const button of signButtons) button.setAttribute('aria-pressed', String(button.dataset.sign === key));
}
for (const button of signButtons) button.addEventListener('click', () => showSign(button.dataset.sign));
document.addEventListener('mekong-language', () => showSign(selectedSign));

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
