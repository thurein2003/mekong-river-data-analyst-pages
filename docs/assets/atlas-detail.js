import {byId, count, downloadCSV, element, fetchFile, label, link, parseCSV, tablePanel} from './common.js';
import {locale, t} from './language.js';
import {locationName} from './atlas-visual.js';
import {waterLink} from './atlas-data.js';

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
    caption.replaceChildren(...(photo.note ? [t(photo.note), ' · '] : []), link(photo.url, photo.credit),
      ...(photo.date ? [' · ', photo.date] : []), ' · ', link(photo.license_url, photo.license));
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

let additional;

async function siteGroups(site) {
  const [source, rows] = await Promise.all([
    series ??= fetchFile('data/atlas-series.json').then(response => response.json()).catch(error => {
      series = undefined;
      throw error;
    }),
    additional ??= fetchFile('data/water-measurements.csv').then(response => response.text()).then(parseCSV).catch(error => {
      console.error(error);
      additional = undefined;
      return [];
    }),
  ]);
  const groups = new Map((source.sites[site] || []).map(group => [
    [group.parameter, group.matrix, group.unit].join('|'), {...group, records: [...group.records]},
  ]));
  for (const row of rows.filter(record => record.site_id === site)) {
    const [parameter, matrix, unit] = [row.analyte_normalized, row.matrix, row.unit_normalized];
    const key = [parameter, matrix, unit].join('|');
    if (!groups.has(key)) groups.set(key, {parameter, matrix, unit, records: []});
    const group = groups.get(key);
    if (group.records.some(record => record.record_id === row.release_record_id)) continue;
    group.records.push({
      record_id: row.release_record_id, site_id: site, start_date: row.sample_date || row.sampling_start_date,
      end_date: row.sample_date || row.sampling_end_date, qualifier: row.qualifier,
      original_result: row.result_as_reported, original_unit: row.unit_as_reported, source_url: row.source_url, source_locator: row.source_locator,
      dataset_version: row.dataset_version, evidence_status: row.evidence_status, plot_value: row.value_numeric || row.reporting_limit,
    });
  }
  for (const group of groups.values()) group.records.sort((a, b) => a.end_date.localeCompare(b.end_date) || a.start_date.localeCompare(b.start_date));
  return [...groups.values()];
}

async function showReadings(site, container) {
  try {
    const groups = await siteGroups(site);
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
    function renderReadings() {
      const {parameter, unit, records, vertical_datum, method} = groups[Number(choices.value)];
      const date = row => row.start_date + (row.end_date !== row.start_date ? ` – ${row.end_date}` : '');
      const span = `${records.map(row => row.start_date).sort()[0]} – ${records.at(-1).end_date}`;
      const versions = [...new Set(records.map(row => row.dataset_version))].join(' / ');
      const caption = element('p', `${count(records.length)} ${t('Records')} · ${unit} · ${span} · ${versions}`, 'subline');
      const latest = records.at(-1);
      const current = element('p', `${t('atlas-latest-result')} · ${date(latest)} · ${latest.original_result} ${latest.original_unit} · `);
      current.append(link(latest.source_url, latest.source_locator || t('Original source')));
      const analytics = element('a', t('wq-view-analytics'));
      analytics.href = waterLink(site, parameter === 'reservoir_water_level' ? 'hydrology' : '', parameter + '|' + unit, groups[Number(choices.value)].matrix);
      const methodNote = [vertical_datum, method].filter(Boolean).join(' · ');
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
      content.replaceChildren(current, caption, ...(methodNote ? [element('p', methodNote, 'subline')] : []), sourceRows, analytics);
    }
    choices.addEventListener('change', renderReadings);
    container.replaceChildren(choices, content);
    renderReadings();
  } catch (error) {
    console.error(error);
    container.replaceChildren(element('p', t('atlas-no-series'), 'subline'));
  }
}

export function showAtlasDetails(row, {category, photos, routes, choose, nearby}) {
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
  detailField(dl, 'Scientific name', p.scientific_name ? element('i', p.scientific_name) : '');
  detailField(dl, 'Common name', p.species_common);
  detailField(dl, 'atlas-origin', p.species_origin ? t(p.species_origin === 'non-native' ? 'atlas-origin-introduced' : p.species_origin) : '');
  if (p.species_scope) detailField(dl, 'atlas-record-scope', t(p.species_scope === 'mekong' ? 'atlas-in-basin' : 'atlas-other-basin'));
  if (p.source_identification && p.source_identification !== p.scientific_name) detailField(dl, 'atlas-original-id', p.source_identification);
  if (p.species_invasion) detailField(dl, 'atlas-invasion-status', link(p.species_invasion.source_url, t(p.species_invasion.value)));
  if (p.species_id) {
    const profile = element('a', t('Species profile'));
    profile.href = 'species.html?id=' + encodeURIComponent(p.species_id);
    detailField(dl, 'Fish', profile);
  }
  if (row.kind === 'pleco' && !p.species_id) {
    const archive = element('a', t('pleco-view-occ'));
    archive.href = 'fish.html#pleco-occurrence';
    detailField(dl, 'Fish', archive);
  }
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
  const sitePhotos = photos[row.id] || [];
  const reference = p.species_photo;
  const gallery = sitePhotos.length ? sitePhotos : reference ? [{
    asset: reference.src, alt: reference.alt, credit: reference.credit, url: reference.source,
    license: reference.license, license_url: reference.licenseUrl, note: 'atlas-species-photo',
  }] : [];
  body.replaceChildren(...(gallery.length ? [photoGallery(gallery)] : []), dl);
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
  if (['station', 'reservoir', 'dam'].includes(row.kind)) {
    const chart = element('details', null, 'atlas-detail-section');
    const slot = element('div', null, 'atlas-chart');
    chart.append(element('summary', t('atlas-readings')), slot);
    chart.addEventListener('toggle', () => {
      if (!chart.open || slot.hasChildNodes()) return;
      slot.append(element('p', t('path-loading'), 'subline'));
      showReadings(p.linked_reservoir_id || p.site_id || row.siteId || row.id, slot);
    });
    body.append(chart);
  }
  const nearbyRows = nearby(row);
  if (nearbyRows.length) {
    const block = element('details', null, 'atlas-detail-section');
    block.append(element('summary', t('atlas-nearby')),
      element('p', t('atlas-nearby-method'), 'subline'));
    const groups = [
      ['atlas-layer-water', ['station']],
      ['atlas-layer-fish', ['fish', 'specimen', 'species', 'pleco']],
      ['atlas-layer-human', ['mine', 'dam', 'industry', 'infrastructure']],
    ];
    for (const [title, allowed] of groups) {
      const matching = nearbyRows.filter(item => allowed.includes(item.row.kind)).slice(0, 4);
      if (!matching.length) continue;
      block.append(element('h4', t(title)));
      const list = element('ul', null, 'atlas-nearby-list');
      for (const {row: target, km} of matching) {
        const item = element('li');
        const distance = new Intl.NumberFormat(locale(), {maximumFractionDigits: 1}).format(km);
        const button = element('button', `${locationName(target)} · ${distance} km`, 'button');
        button.type = 'button';
        button.addEventListener('click', () => choose.open(target, button));
        item.append(button);
        list.append(item);
      }
      block.append(list);
    }
    body.append(block);
  }
  document.querySelector('.map-sidebar').scrollTop = 0;
}
