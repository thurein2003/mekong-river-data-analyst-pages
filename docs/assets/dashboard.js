import {byId, count, countries, countryLabel, element, link, options, recordsFor, releaseInfo, tablePanel} from './common.js';
import {dateMatches, iso, plot, records, showFailure, startFish, startWater, windowLabel} from './charts.js';
import {t} from './language.js';

function showCoverage(release) {
  const show = tablePanel(byId('coverage'), document.createElement('div'), [
    ['Country', row => t(countries[row.country])],
    ['Environmental records', row => count(row.measurements)],
    ['Monitoring dates', row => row.water_span.length ? windowLabel(row.water_span) : t('No public measurements')],
    ['Fish event records', row => count(row.fish_events)],
    ['News mentions', row => count(row.mentions)],
  ]);
  show(['MM', 'TH', 'CN', 'LA', 'KH', 'VN'].map(code => ({...release.coverage[code], country: code})));
}

function startNews(rows, release) {
  const country = byId('news-country'), mode = byId('news-mode');
  const from = byId('news-from'), to = byId('news-to');
  function labels() {
    options(country, Object.entries(countries), {all: 'All countries'});
    options(mode, [['articles', 'Distinct articles'], ['mentions', 'Mentions']], {all: null});
  }
  labels();
  const show = records('news', [
    ['Article', row => link(row.source_url, row.headline || row.article_id)], ['Publisher', row => row.outlet],
    ['Published', row => row.publication_date], ['Location covered', row => countryLabel(row.event_country)],
    ['Mention ID', row => row.mention_id], ['Linked fish event ID', row => row.linked_fish_observation_id],
  ], release.version, 'news-mentions');
  function draw() {
    const invalid = from.value && to.value && from.value > to.value;
    const selected = invalid ? [] : rows.filter(row =>
      (!country.value || row.event_country.split('|').includes(country.value)) &&
      dateMatches([row.publication_date, row.publication_date], from.value, to.value),
    );
    const dates = new Map();
    const articles = new Set(selected.map(row => row.article_id));
    for (const row of selected) {
      if (!iso.test(row.publication_date)) continue;
      const month = `${row.publication_date.slice(0, 7)}-01`;
      if (!dates.has(month)) dates.set(month, new Set());
      dates.get(month).add(mode.value === 'articles' ? row.article_id : row.mention_id);
    }
    const months = [...dates.keys()].sort();
    const numbers = months.map(month => dates.get(month).size);
    const measure = t(mode.value === 'articles' ? 'Distinct articles' : 'Mentions');
    const total = numbers.reduce((sum, value) => sum + value, 0);
    byId('news-count').textContent = `${count(articles.size)} ${t('distinct articles')} · ${count(selected.length)} ${t('mentions')} · ${count(total)} ${t('plotted by publication month')} · v${release.version}`;
    plot('news', months.length ? [{type: 'bar', x: months, y: numbers, marker: {color: '#236780'},
      hovertemplate: `%{x|%B %Y}<br>%{y} ${measure}<extra></extra>`}] : [], {
      xaxis: {title: {text: t('Publication month')}},
      yaxis: {title: {text: measure}, rangemode: 'tozero', dtick: 1},
    }, invalid ? 'Choose an end date on or after the start date.' : 'No dated news citations match the selection.');
    show(selected);
  }
  byId('news-filters').addEventListener('change', draw);
  byId('news-filters').addEventListener('submit', event => event.preventDefault());
  document.addEventListener('mekong-language', () => {labels(); draw();});
  draw();
}

function navCurrent() {
  const section = ['#water-quality', '#fish-health'].includes(location.hash) ? location.hash : '';
  const href = section === '#fish-health' ? 'fish.html' : `./${section}`;
  for (const item of document.querySelectorAll('.main-nav a')) {
    if (item.getAttribute('href') === href) item.setAttribute('aria-current', section ? 'location' : 'page');
    else item.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange', navCurrent);
navCurrent();

try {
  const release = await releaseInfo();
  showCoverage(release);
  document.addEventListener('mekong-language', () => showCoverage(release));
  const starters = {water: startWater, fish: startFish, news: startNews};
  await Promise.all(Object.entries(starters).map(async ([section, start]) => {
    try { start(await recordsFor(release, section), release); }
    catch (error) { console.error(error); showFailure(section); }
  }));
} catch (error) {
  console.error(error);
  byId('coverage').textContent = t('Public coverage could not load.');
  for (const section of ['water', 'fish', 'news']) showFailure(section);
}
