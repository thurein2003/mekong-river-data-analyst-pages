import {byId, element, fetchFile, link} from './common.js';
import {t} from './language.js';

const target = byId('staff-notes');
const charts = new Set(['relationships', 'distributions', 'monitoring-coverage', 'fish-categories', 'fish-observation-archive']);
const fields = ['title', 'author', 'published_date', 'method', 'interpretation', 'source_dataset', 'source_url'];

function valid(note) {
  if (!note || !fields.every(key => typeof note[key] === 'string' && note[key].trim())) return false;
  const date = new Date(note.published_date);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== note.published_date) return false;
  try {
    const url = new URL(note.source_url);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && (!note.chart || charts.has(note.chart));
  } catch {
    return false;
  }
}

function message(key) {
  const text = element('p', t(key), 'subline');
  text.dataset.i18n = key;
  target.replaceChildren(text);
}

function render(notes) {
  if (!notes.length) {
    message('staff-release-empty');
    return;
  }
  target.replaceChildren(...notes.map(note => {
    const article = element('article', null, 'staff-note');
    const method = element('p');
    method.append(element('strong', t('staff-release-method')), ' ', note.method);
    const sources = element('p');
    sources.append(link(note.source_url, note.source_dataset));
    if (note.chart) {
      const chart = element('a', t('staff-release-chart'));
      chart.href = '#' + note.chart;
      sources.append(' · ', chart);
    }
    article.append(element('h3', note.title), element('p', note.author + ' · ' + note.published_date, 'subline'),
      method, element('p', note.interpretation), sources);
    return article;
  }));
}

try {
  const notes = await fetchFile('data/staff-notes.json').then(response => response.json());
  if (!Array.isArray(notes) || notes.some(note => !valid(note))) throw new Error('Invalid staff analysis entry');
  notes.sort((a, b) => b.published_date.localeCompare(a.published_date));
  render(notes);
  document.addEventListener('mekong-language', () => render(notes));
} catch (error) {
  console.error(error);
  message('staff-release-error');
}
