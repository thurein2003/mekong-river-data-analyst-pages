import {byId, count, countries, countryLabel, element, link, options, recordsFor, releaseInfo} from './common.js';
import {plot, records, showFailure, startFish, startWater, windowLabel} from './charts.js';

const countryOptions = Object.entries(countries);
const iso = /^\d{4}-\d{2}-\d{2}$/;

function coverageCard(code, data) {
  const card = element('article', null, 'coverage-card');
  const list = element('dl');
  card.append(element('h3', countries[code]), list);
  for (const [title, total] of [['Environmental records', data.measurements], ['Fish event records', data.fish_events], ['News mentions', data.mentions]]) {
    const row = element('div', null, 'coverage-stat');
    row.append(element('dt', title), element('dd', count(total)));
    list.append(row);
  }
  const note = data.measurements ? `Environmental coverage ${windowLabel(data.water_span)}` : code === 'MM'
    ? 'No public station chemistry. The indexed fish-event report remains unresolved.'
    : 'No environmental measurements in the public release.';
  card.append(element('p', note, 'coverage-note'));
  return card;
}

function showCoverage(release) {
  const grid = byId('coverage');
  grid.replaceChildren(...['MM', 'TH', 'CN'].map(code => coverageCard(code, release.coverage[code])));
  const other = element('details', null, 'more-coverage');
  const extra = element('div', null, 'coverage-grid');
  extra.append(...['LA', 'KH', 'VN'].map(code => coverageCard(code, release.coverage[code])));
  other.append(element('summary', 'Other Mekong countries'), extra);
  grid.append(other);
}

function startNews(rows, release) {
  const country = byId('news-country'), mode = byId('news-mode');
  options(country, countryOptions, {all: 'All countries'});
  const show = records('news', [
    ['Article', row => link(row.source_url, row.headline || row.article_id)], ['Publisher', row => row.outlet],
    ['Published', row => row.publication_date], ['Location covered', row => countryLabel(row.event_country)],
    ['Mention ID', row => row.mention_id], ['Linked fish event ID', row => row.linked_fish_observation_id],
  ], release.version, 'news-mentions');
  function draw() {
    const selected = rows.filter(row => !country.value || row.event_country.split('|').includes(country.value));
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
    const measure = mode.value === 'articles' ? 'Distinct articles' : 'Mentions';
    const total = numbers.reduce((sum, value) => sum + value, 0);
    byId('news-count').textContent = `${count(articles.size)} distinct articles · ${count(selected.length)} mentions · ${count(total)} ${measure.toLowerCase()} plotted by publication month · Dataset v${release.version}`;
    plot('news', months.length ? [{type: 'bar', x: months, y: numbers, marker: {color: '#991b34'},
      hovertemplate: `%{x|%B %Y}<br>%{y} ${measure.toLowerCase()}<extra></extra>`}] : [], {
      xaxis: {type: 'date', title: {text: 'Publication month'}, gridcolor: '#eee9ec'},
      yaxis: {title: {text: measure}, rangemode: 'tozero', dtick: 1, gridcolor: '#eee9ec'},
    }, 'No dated news citations match the selection.');
    show(selected);
  }
  byId('news-filters').addEventListener('change', draw);
  draw();
}

try {
  const release = await releaseInfo();
  showCoverage(release);
  const starters = {water: startWater, fish: startFish, news: startNews};
  await Promise.all(Object.entries(starters).map(async ([section, start]) => {
    try { start(await recordsFor(release, section), release); }
    catch (error) { console.error(error); showFailure(section); }
  }));
} catch (error) {
  console.error(error);
  byId('coverage').textContent = 'Public coverage could not load.';
  for (const section of ['water', 'fish', 'news']) showFailure(section);
}
