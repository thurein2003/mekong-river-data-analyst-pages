import {byId, count, downloadCSV, element, fetchFile, label, link, tablePanel} from './common.js';
import {locale, t} from './language.js';
import {locationName} from './atlas-visual.js';

const details = byId('map-detail');
const body = byId('map-detail-content');
let series;

export function detailField(list, title, value) {
  if (!value) return;
  const cell = element('dd');
  cell.append(value);
  list.append(element('dt', t(title)), cell);
}

function section(title, text) {
  const block = element('section', null, 'atlas-detail-section');
  block.append(element('h4', t(title)), element('p', t(text)));
  return block;
}

function photoGallery(photos) {
  if (!photos.length) return element('p', t('atlas-no-photo'), 'atlas-no-photo');
  const figure = element('figure', null, 'atlas-photo');
  const image = element('img');
  image.decoding = 'async';
  const caption = element('figcaption');
  const navigation = element('div', null, 'atlas-gallery');
  function select(index) {
    const photo = photos[index];
    image.hidden = false;
    image.src = photo.asset;
    image.alt = photo.alt || photo.credit;
    caption.replaceChildren(link(photo.url, photo.credit), ' · ', photo.date || '', ' · ', link(photo.license_url, photo.license));
    for (const button of navigation.children) button.setAttribute('aria-pressed', String(Number(button.dataset.index) === index));
  }
  image.addEventListener('error', () => {
    image.hidden = true;
    caption.prepend(element('span', `${t('atlas-no-photo')} `));
  });
  figure.append(image, caption);
  if (photos.length > 1) {
    photos.forEach((_, index) => {
      const button = element('button', count(index + 1), 'button');
      button.type = 'button';
      button.dataset.index = index;
      button.setAttribute('aria-label', `${t('atlas-photograph')} ${count(index + 1)}`);
      button.addEventListener('click', () => select(index));
      navigation.append(button);
    });
    figure.append(navigation);
  }
  select(0);
  return figure;
}

function chartCanvas(rows, unit, parameter) {
  const canvas = element('canvas');
  canvas.width = 660;
  canvas.height = 320;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${t('atlas-readings')} · ${unit}`);
  const ctx = canvas.getContext('2d');
  const dates = rows.map(row => Date.parse(row.start_date));
  const values = rows.map(row => Number(row.plot_value));
  const dataMin = Math.min(...values), dataMax = Math.max(...values);
  const padding = Math.max((dataMax - dataMin) * .09, .0001);
  const lo = parameter === 'reservoir_water_level' ? dataMin - padding : Math.min(0, dataMin);
  const hi = dataMax + padding;
  const x0 = 112, x1 = 631, y0 = 256, y1 = 38;
  const first = Math.min(...dates), last = Math.max(...dates);
  const x = date => last === first ? (x0 + x1) / 2 : x0 + (x1 - x0) * (date - first) / (last - first);
  const y = value => y0 - (y0 - y1) * (value - lo) / (hi - lo);
  ctx.font = '24px Inter, system-ui';
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'right';
  for (let i = 0; i < 4; i++) {
    const value = lo + (hi - lo) * i / 3;
    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(x0, y(value));
    ctx.lineTo(x1, y(value));
    ctx.stroke();
    const precision = parameter === 'reservoir_water_level' ? {maximumFractionDigits: 1} : {maximumSignificantDigits: 3};
    const tick = new Intl.NumberFormat(locale(), precision).format(value);
    ctx.fillText(tick, x0 - 11, y(value) + 8);
  }
  const time = new Intl.DateTimeFormat(locale(), {year: 'numeric', month: 'short', calendar: 'gregory', timeZone: 'UTC'});
  ctx.textAlign = 'left';
  ctx.fillText(time.format(first), x0, 299);
  if (first !== last) {
    ctx.textAlign = 'right';
    ctx.fillText(time.format(last), x1, 299);
  }
  for (const [index, value] of values.entries()) {
    const px = x(dates[index]), py = y(value);
    ctx.beginPath();
    if (rows[index].qualifier === '<') {
      ctx.moveTo(px - 8, py - 5);
      ctx.lineTo(px + 8, py - 5);
      ctx.lineTo(px, py + 8);
      ctx.closePath();
      ctx.strokeStyle = '#a62121';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    } else {
      ctx.arc(px, py, 5.7, 0, Math.PI * 2);
      ctx.fillStyle = '#176480';
      ctx.fill();
    }
  }
  return canvas;
}

async function loadCharts(site, container) {
  try {
    const source = await (series ??= fetchFile('data/atlas-series.json').then(response => response.json()).catch(error => {
      series = undefined;
      throw error;
    }));
    const groups = source.sites[site] || [];
    if (!groups.length) {
      container.replaceChildren(element('p', t('atlas-no-series'), 'subline'));
      return;
    }
    const choices = element('select');
    choices.setAttribute('aria-label', t('atlas-parameter'));
    groups.forEach(({parameter, matrix, unit}, index) => {
      choices.add(new Option(`${t(label(parameter))} · ${t(label(matrix))} · ${unit}`, index));
    });
    const preferred = groups.findIndex(group => group.parameter === 'arsenic' && group.matrix === 'surface_water');
    if (preferred >= 0) choices.selectedIndex = preferred;
    const content = element('div');
    function plot() {
      const {parameter, unit, records, vertical_datum, method} = groups[Number(choices.value)];
      const date = row => row.start_date + (row.end_date !== row.start_date ? ` – ${row.end_date}` : '');
      const span = `${records[0].start_date} – ${records.map(row => row.end_date).sort().at(-1)}`;
      const figure = chartCanvas(records, unit, parameter);
      const caption = element('p', `${count(records.length)} ${t('Records')} · ${unit} · ${span} · ${records[0].dataset_version}`, 'subline');
      const methodNote = [vertical_datum, method].filter(Boolean).join(' · ');
      const note = records.some(row => row.qualifier === '<') ? element('p', t('atlas-censored'), 'subline') : null;
      const sourceRows = element('details', null, 'atlas-detail-section');
      const table = element('div', null, 'table-scroll'), pager = element('div', null, 'pager');
      const save = element('button', t('Download CSV'), 'button');
      save.type = 'button';
      save.addEventListener('click', () => downloadCSV(records, `${site}-${parameter}.csv`));
      sourceRows.append(element('summary', t('atlas-source-rows')), table, pager, save);
      tablePanel(table, pager, [
        ['path-chart-window', date], ['Reported result', row => `${row.original_result} ${row.original_unit}`],
        ['Original source', row => link(row.source_url, row.source_locator || t('Original source'))],
      ], 6)(records);
      content.replaceChildren(caption, figure, ...(methodNote ? [element('p', methodNote, 'subline')] : []), ...(note ? [note] : []), sourceRows);
    }
    choices.addEventListener('change', plot);
    container.replaceChildren(choices, content);
    plot();
  } catch (error) {
    console.error(error);
    container.replaceChildren(element('p', t('atlas-no-series'), 'subline'));
  }
}

export function showAtlasDetails(row, {category, photos, routes, choose}) {
  details.hidden = false;
  byId('map-detail-title').textContent = locationName(row);
  const p = row.properties || {};
  const dl = element('dl');
  const date = row.date || [row.startDate, row.endDate].filter(Boolean).join(' – ');
  const source = element('div');
  source.append(link(row.sourceUrl, t('Original source')));
  if (row.sourceLocator) source.append(element('span', row.sourceLocator, 'subline'));
  detailField(dl, 'atlas-category', t(category));
  if (p.subtype) detailField(dl, 'atlas-subtype', p.subtype);
  if (row.nameAsReported && row.nameAsReported !== row.name) detailField(dl, 'atlas-local-name', row.nameAsReported);
  const countries = row.countries || [row.country];
  detailField(dl, 'Country', countries.filter(Boolean).map(choose.country).join(' / '));
  detailField(dl, 'atlas-admin', [row.province, p.district, p.city, p.township, p.commune, p.village].filter(Boolean).join(' · '));
  detailField(dl, 'wq-community', p.nearby_communities);
  detailField(dl, 'wq-materials', p.materials || p.commodity);
  detailField(dl, 'wq-updated', p.source_last_updated || p.last_updated);
  detailField(dl, 'Publication date', p.publication_date);
  detailField(dl, 'Reuse', p.source_license);
  detailField(dl, 'wq-credit', p.source_attribution);
  detailField(dl, 'River or catchment', row.river);
  if (p.watershed && p.watershed !== row.river) detailField(dl, 'atlas-watershed', p.watershed);
  if (Number.isFinite(p.cropland_sample_fraction)) {
    const displayRate = new Intl.NumberFormat(locale(), {style: 'percent', maximumFractionDigits: 1});
    detailField(dl, 'atlas-crop-share', `${displayRate.format(p.cropland_sample_fraction)} · ${count(p.cropland_sample_count)} / ${count(p.land_cover_sample_count)}`);
  }
  if (p.source_asset_url) detailField(dl, 'atlas-source-raster', link(p.source_asset_url, p.original_tile));
  detailField(dl, p.date_role === 'approval' ? 'wq-approval' : 'Sampling or observation date', date || (row.kind in choose.kinds ? t('Date unavailable') : ''));
  if (p.operational_status) {
    const status = [p.operational_status, p.status_as_of].filter(Boolean).join(' · ');
    detailField(dl, 'atlas-operation', p.status_source_url ? link(p.status_source_url, status) : status);
  }
  detailField(dl, 'atlas-construction', p.construction_date_as_reported || String(p.construction_year_as_reported || ''));
  if (p.height_m) detailField(dl, 'atlas-height', `${p.height_m} m`);
  if (p.production_as_reported) detailField(dl, 'wq-production', [p.production_as_reported, p.production_unit].join(' '));
  if (p.installed_power_mw) detailField(dl, 'atlas-power', `${p.installed_power_mw} MW`);
  if (p.reservoir_area_km2) detailField(dl, 'atlas-area', `${p.reservoir_area_km2} km²`);
  if (p.capacity_million_m3) detailField(dl, 'atlas-storage', `${p.capacity_million_m3} × 10⁶ m³`);
  detailField(dl, 'Evidence status', t(row.evidence || ''));
  detailField(dl, 'Location precision', row.coordinateScope || row.context || t('Coordinates unavailable'));
  if (Number.isFinite(row.lat) && Number.isFinite(row.lon)) {
    const digits = row.coordinateType === 'reported-area' ? 3 : 5;
    detailField(dl, 'atlas-coordinates', `${row.lat.toFixed(digits)}, ${row.lon.toFixed(digits)}`);
  }
  detailField(dl, 'Original source', source);
  if (p.related_study_url) detailField(dl, 'wq-related-study', link(p.related_study_url, p.related_study_title || t('Original source')));
  const locationReference = row.locationSourceUrl || p.location_reference_url;
  if (locationReference && locationReference !== row.sourceUrl) detailField(dl, 'Location reference', link(locationReference, p.location_reference_locator || t('Location reference')));
  if (p.original_image_url) detailField(dl, 'wq-source-image', link(p.original_image_url, t('wq-source-image')));
  body.replaceChildren(photoGallery(photos[row.id] || []), dl);
  if (row.recordCount > 1) detailField(dl, 'Records', count(row.recordCount));
  if (row.summary) body.append(section(row.kind === 'station' ? 'Example station record' : 'atlas-description-label', row.summary));
  if (p.environmental_findings) body.append(section('atlas-findings', p.environmental_findings));
  if (p.environmental_risks) body.append(section('atlas-risk', p.environmental_risks));
  if (['mine', 'dam', 'station', 'industry', 'river', 'direction', 'infrastructure'].includes(row.kind)) {
    const network = element('details', null, 'atlas-detail-section');
    const related = routes[row.id];
    network.append(element('summary', t('atlas-connected')));
    if (related?.length) {
      const links = element('div', null, 'atlas-related');
      for (const entry of related) {
        const target = choose.lookup(entry.id);
        if (!target) continue;
        const button = element('button', `${t(entry.direction === 'upstream' ? 'atlas-upstream' : 'atlas-downstream')} · ${locationName(target)}`, 'button');
        button.type = 'button';
        button.addEventListener('click', () => choose.open(target, button));
        const line = element('div');
        line.append(button);
        if (entry.origin_reach_id) {
          const route = `${entry.origin_reach_id} · ${entry.destination_reach_id} · ${entry.origin_offset_m} m / ${entry.destination_offset_m} m`;
          line.append(element('p', route, 'subline'));
        }
        if (entry.source_url) line.append(link(entry.source_url, t('Location reference')));
        links.append(line);
      }
      network.append(links, element('p', t('atlas-connect-context'), 'subline'));
    } else network.append(element('p', t('atlas-no-route'), 'subline'));
    body.append(network);
  }
  if (['station', 'fish', 'reservoir', 'dam'].includes(row.kind)) {
    const chart = element('details', null, 'atlas-detail-section');
    const slot = element('div', null, 'atlas-chart');
    chart.append(element('summary', t('atlas-readings')), slot);
    chart.addEventListener('toggle', () => {
      if (chart.open && !slot.hasChildNodes()) {
        slot.append(element('p', t('path-loading'), 'subline'));
        loadCharts(p.linked_reservoir_id || row.id, slot);
      }
    });
    body.append(chart);
  }
  document.querySelector('.map-sidebar').scrollTop = 0;
}
