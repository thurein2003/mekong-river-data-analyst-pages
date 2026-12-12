import {byId, count, element, fetchFile, link, parseCSV, tablePanel} from './common.js';
import {locale, t} from './language.js';

const sob = {
  status: 'Reported laboratory finding',
  date: '2025-05-20', dateLabel: 'path-briefing',
  location: 'path-sob', publisher: 'Thai PBS The Active',
  source: 'https://theactive.thaipbs.or.th/news/pollution-20250521-2',
};
const signs = {
  head: {...sob, zone: [6, 52, 23, 30]},
  body: {
    zone: [31, 33, 30, 33], status: 'Reported sighting or event',
    date: '2026-04-21', dateLabel: 'path-catch', location: 'path-don',
    source: 'https://www.khaosodenglish.com/news/2026/04/22/abnormal-fish-found-in-mekong-near-loei-sent-for-tests/amp/',
    publisher: 'Khaosod English', photo: 'https://csite.thaipbs.or.th/newsdetail/54495',
  },
  fin: {
    zone: [47, 61, 19, 25], status: 'Documented fish observation',
    date: '2026-11-24', dateLabel: 'path-inspected', location: 'path-hat',
    source: 'https://www.tnews.co.th/social/social-news/664416', publisher: 'Tnews',
  },
  tail: {...sob, zone: [72, 31, 19, 49]},
};

const signButtons = [...document.querySelectorAll('[data-sign]')];
let selected = 'body';

function formatDate(iso, style) {
  return new Intl.DateTimeFormat(locale(), {timeZone: 'UTC', calendar: 'gregory', ...style}).format(new Date(iso));
}

function showSign(key, animate = false) {
  selected = key;
  const sign = signs[key];
  byId('sign-title').textContent = t(`path-${key}-title`);
  byId('sign-text').textContent = t(`path-${key}-copy`);
  byId('sign-status').textContent = t(sign.status);
  byId('sign-date-label').textContent = t(sign.dateLabel);
  byId('sign-date').dateTime = sign.date;
  byId('sign-date').textContent = formatDate(sign.date, {day: 'numeric', month: 'short', year: 'numeric'});
  byId('sign-location').textContent = t(sign.location);
  byId('sign-source').href = sign.source;
  byId('sign-source').textContent = sign.publisher;
  byId('sign-photo').hidden = !sign.photo;
  byId('sign-credit').hidden = !sign.photo;
  if (sign.photo) {
    byId('sign-photo').href = sign.photo;
    byId('sign-credit').replaceChildren(
      document.createTextNode(`${t('path-photo-by')} `),
      Object.assign(element('span', 'ชาญณรงค์ วงษ์ลา'), {lang: 'th'}),
      document.createTextNode(' (Channarong Wongla), Thai PBS C-Site.'),
    );
  }
  const region = byId('path-region');
  for (const [index, name] of ['x', 'y', 'w', 'h'].entries()) region.style.setProperty(`--zone-${name}`, `${sign.zone[index]}%`);
  for (const button of signButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.sign === key));
    button.setAttribute('aria-label', t(`path-${button.dataset.sign}`));
  }
  if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    byId('sign-title').animate([{opacity: .55, transform: 'translateY(2px)'}, {opacity: 1, transform: 'translateY(0)'}], {duration: 180, easing: 'ease-out'});
  }
}

for (const button of signButtons) button.addEventListener('click', () => showSign(button.dataset.sign, selected !== button.dataset.sign));
document.addEventListener('mekong-language', () => showSign(selected));
showSign(selected);

const exactResult = row => `${row.result_as_reported} ${row.unit_as_reported}`;
const windowText = row => `${row.sampling_start_date} – ${row.sampling_end_date}`;
const waterRows = byId('path-water-rows');
const showRows = waterRows && tablePanel(waterRows, element('div'), [
  ['path-chart-window', windowText],
  ['Reported result', exactResult],
  ['path-chart-source', row => link(row.primary_source_url, row.primary_source_locator)],
], Number.MAX_SAFE_INTEGER);

function drawWater(rows) {
  const chart = byId('path-water-chart');
  if (!rows.length) {
    chart.replaceChildren(element('p', t('No public records match the selected filters.'), 'path-small'));
    return;
  }
  const dates = rows.map(row => Date.parse(row.sampling_start_date));
  const first = Math.min(...dates);
  const last = Math.max(...rows.map(row => Date.parse(row.sampling_end_date)));
  const x = date => 2 + 96 * (date - first) / Math.max(last - first, 1);
  const values = rows.map(row => Number(row.qualifier === '<' ? row.reporting_limit : row.value_numeric));
  const maximum = Math.max(...values);
  const tickStep = .01 * Math.max(1, Math.ceil(maximum / .05));
  const top = Math.max(tickStep, Math.ceil(maximum / tickStep) * tickStep);
  const y = value => 100 * (1 - value / top);
  const heading = element('div', null, 'path-chart-head');
  const title = element('h4', t('path-chart-title'));
  title.id = 'path-plot-title';
  const range = `${new Date(first).toISOString().slice(0, 10)} – ${new Date(last).toISOString().slice(0, 10)}`;
  heading.append(title, element('span', `${count(rows.length)} ${t('path-rounds')} · v${rows[0].dataset_version} · ${range}`, 'path-small'));
  const plot = element('div', null, 'path-chart-body');
  plot.setAttribute('role', 'group');
  plot.setAttribute('aria-labelledby', title.id);
  for (let tick = 0; tick <= Math.round(top / tickStep); tick++) {
    const value = tick * tickStep;
    const grid = element('span', null, 'path-grid');
    grid.setAttribute('aria-hidden', 'true');
    grid.style.setProperty('--y', `${y(value)}%`);
    grid.append(element('span', value.toFixed(2)));
    plot.append(grid);
  }
  for (const fraction of [0, 1 / 3, 2 / 3, 1]) {
    const date = first + (last - first) * fraction;
    const tick = element('span', formatDate(date, {month: 'short', year: '2-digit'}), 'path-tick');
    tick.style.setProperty('--x', `${x(date)}%`);
    tick.setAttribute('aria-hidden', 'true');
    plot.append(tick);
  }
  const readout = element('p', null, 'path-chart-readout');
  readout.setAttribute('role', 'status');
  rows.forEach((row, index) => {
    const result = `${windowText(row)} · ${exactResult(row)}`;
    const mark = element('button', null, 'path-mark');
    mark.type = 'button';
    mark.style.setProperty('--x', `${x(dates[index])}%`);
    mark.style.setProperty('--y', `${y(values[index])}%`);
    if (row.qualifier === '<') mark.dataset.censored = '';
    mark.setAttribute('aria-label', result);
    mark.title = result;
    mark.append(element('span'));
    mark.addEventListener('click', () => { readout.textContent = result; });
    mark.addEventListener('focus', () => { readout.textContent = result; });
    plot.append(mark);
  });
  const legend = element('div', null, 'path-legend');
  for (const [symbol, key] of [['dot', 'path-chart-measured'], ['triangle', 'path-chart-reporting']]) {
    const item = element('span');
    item.append(element('i', null, symbol), document.createTextNode(t(key)));
    legend.append(item);
  }
  chart.replaceChildren(heading, plot, legend, element('p', t('path-chart-method'), 'path-small'), readout);
  showRows(rows);
}

if (waterRows) fetchFile('data/pathology-water.csv').then(response => response.text()).then(parseCSV).then(rows => {
  drawWater(rows);
  document.addEventListener('mekong-language', () => drawWater(rows));
}).catch(error => {
  console.error(error);
  const loading = byId('path-water-loading');
  loading.dataset.i18n = 'path-chart-error';
  loading.textContent = t('path-chart-error');
});
