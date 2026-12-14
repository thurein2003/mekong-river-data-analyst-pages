import {locale, t} from './language.js';

export const countries = {MM: 'Myanmar', TH: 'Thailand', CN: 'China', LA: 'Laos', KH: 'Cambodia', VN: 'Vietnam'};
export const byId = id => document.getElementById(id);
export const count = value => new Intl.NumberFormat(locale()).format(value);
export const countryLabel = value => value.split('|').filter(Boolean).map(code => t(countries[code] || code)).join(', ');
export const label = value => value ? value.replaceAll('_', ' ').replace(/^[a-z]/, char => char.toUpperCase()) : '';

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function link(url, text) {
  try {
    const address = new URL(url);
    if (!['http:', 'https:'].includes(address.protocol) || address.username || address.password) return document.createTextNode('Unavailable');
    const node = element('a', text);
    node.href = address.href;
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
    return node;
  } catch {
    return document.createTextNode('Unavailable');
  }
}

export async function fetchFile(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response;
}

export function parseCSV(csv) {
  const rows = [];
  let row = [], field = '', quoted = false;
  const source = csv.replace(/^\uFEFF/, '');
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === '"') {
      if (quoted && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      row.push(field);
      field = '';
    } else if ((char === '\r' || char === '\n') && !quoted) {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (row.length || field) rows.push([...row, field]);
  if (quoted || !rows.length) throw new Error('Invalid public CSV');
  const columns = rows.shift();
  if (rows.some(values => values.length !== columns.length)) throw new Error('Public CSV columns do not match');
  return rows.map(values => Object.fromEntries(columns.map((key, index) => [key, values[index]])));
}

export async function recordsFor(release, key) {
  const entry = release.files[key];
  const rows = parseCSV(await (await fetchFile(`data/${entry.file}`)).text());
  if (rows.length !== entry.rows || rows.some(row => row.dataset_version !== release.version)) {
    throw new Error('Record count or dataset version does not match the public release');
  }
  return rows;
}

let releasePromise;
export function releaseInfo() {
  return releasePromise ??= fetchFile('data/release.json').then(response => response.json()).then(release => {
    function stamp() {
      for (const node of document.querySelectorAll('[data-release]')) {
        node.textContent = `${t('Dataset')} v${release.version} · ${release.release_date}`;
      }
    }
    document.addEventListener('mekong-language', stamp);
    stamp();
    return release;
  }).catch(error => {
    releasePromise = undefined;
    throw error;
  });
}

export function options(select, values, {all = 'All', preferred = ''} = {}) {
  const prior = select.value || preferred;
  select.replaceChildren();
  if (all != null) select.add(new Option(t(all), ''));
  for (const [value, text] of values) select.add(new Option(t(text), value));
  if ([...select.options].some(option => option.value === prior)) select.value = prior;
  select.disabled = !values.length;
}

export function tablePanel(table, pager, columns, pageSize = 12) {
  return function show(rows, requested = 0) {
    table.replaceChildren();
    pager.replaceChildren();
    if (!rows.length) {
      table.append(element('p', t('No public records match the selected filters.'), 'empty'));
      return;
    }
    const pages = Math.ceil(rows.length / pageSize);
    const current = Math.min(requested, pages - 1);
    const tab = element('table');
    const headings = element('tr');
    for (const [heading] of columns) {
      const cell = element('th', t(heading));
      cell.scope = 'col';
      headings.append(cell);
    }
    const head = element('thead');
    head.append(headings);
    tab.append(head);
    const body = element('tbody');
    for (const data of rows.slice(current * pageSize, (current + 1) * pageSize)) {
      const line = element('tr');
      for (const [, render] of columns) {
        const value = render(data);
        const cell = element('td');
        if (value instanceof Node) cell.append(value);
        else cell.textContent = value || '—';
        line.append(cell);
      }
      body.append(line);
    }
    tab.append(body);
    table.append(tab);
    if (pages > 1) {
      const previous = element('button', t('Previous'), 'button');
      const next = element('button', t('Next'), 'button');
      previous.type = next.type = 'button';
      previous.disabled = current === 0;
      next.disabled = current === pages - 1;
      previous.addEventListener('click', () => { show(rows, current - 1); pager.querySelector('button:not(:disabled)')?.focus(); });
      next.addEventListener('click', () => { show(rows, current + 1); pager.querySelector('button:last-child:not(:disabled), button:first-child:not(:disabled)')?.focus(); });
      pager.append(previous, element('span', `Page ${count(current + 1)} of ${count(pages)}`), next);
    }
  };
}

export function downloadCSV(rows, name) {
  if (!rows.length) return;
  const quote = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const keys = Object.keys(rows[0]);
  const text = [keys.map(quote).join(','), ...rows.map(row => keys.map(key => quote(row[key])).join(','))].join('\r\n');
  downloadBlob(new Blob(['\uFEFF', text, '\r\n'], {type: 'text/csv;charset=utf-8'}), name);
}

export function downloadBlob(blob, name) {
  const address = URL.createObjectURL(blob);
  const anchor = element('a');
  anchor.href = address;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(address), 1000);
}
