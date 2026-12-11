import {byId, countries, element, fetchFile, link, tablePanel} from './common.js';
import {t} from './language.js';
import {loadSpecies, photoPath} from './species-data.js';
import {addSpeciesEvidence, readRegions} from './species-map.js';

const root = byId('profile-content');
const requested = new URLSearchParams(location.search).get('id') || '';
const traitFields = [
  ['habitat', 'Natural habitat'],
  ['identification', 'Physical characteristics'],
  ['behavior', 'Diet and behavior'],
  ['ecologicalRole', 'Ecological role'],
  ['risks', 'Risks and vulnerabilities'],
  ['humanUse', 'Human and economic importance'],
  ['health', 'Fish health and pollution'],
];
const candidates = new Set(['bagarius-vegrandis', 'bagarius-lica', 'bagarius-suchus']);
const marketLanguages = {MM: 'Burmese', TH: 'Thai', CN: 'Chinese', LA: 'Lao', KH: 'Khmer', VN: 'Vietnamese'};
let map;

function section(title) {
  const node = element('section');
  node.append(element('h2', t(title)));
  return node;
}

function table(columns, rows) {
  const host = element('div', null, 'table-scroll');
  const content = element('div');
  const pager = element('div', null, 'pager');
  content.append(host, pager);
  tablePanel(host, pager, columns, 12)(rows);
  return content;
}

function figure(row) {
  const holder = element('figure', null, 'profile-image');
  const image = element('img');
  image.src = photoPath(row.photo);
  image.alt = row.photo.alt || row.scientific;
  const caption = element('figcaption');
  caption.append(row.photo.credit, ' · ', link(row.photo.source, t('Photograph source')), ' · ',
    link(row.photo.licenseUrl, row.photo.license), element('span', row.photo.note || '', 'subline'));
  holder.append(image, caption);
  return holder;
}

function locationSection(row) {
  const location = section('Origin and distribution');
  const p = row.profile || {};
  if (p.nativeRegion) location.append(element('p', p.nativeRegion));
  if (row.locations.length) location.append(table([
    ['Country', record => t(countries[record.country_code] || 'Location unspecified')],
    ['Waterway or locality', record => record.waterbody],
    ['Native or introduced', record => record.origin || t('Unrecorded')],
    ['Source', record => link(record.source_url, record.source_locator || t('Original source'))],
  ], row.locations));
  else location.append(element('p', t('The checklist records this name at basin level. Country-level localities have not been verified for this profile.')));
  const mapbox = element('div', null, 'profile-map');
  mapbox.id = 'profile-map';
  mapbox.setAttribute('aria-label', t('Interactive distribution map'));
  location.append(mapbox);
  const context = row.ranges.length
    ? t('Shading identifies ecoregions containing modeled sub-basins. Dots mark separately published coordinates.')
    : t('The basin outline provides geographic context. Dots appear only for locations with published coordinates.');
  const mapNote = element('p', context, 'profile-map-caption');
  mapNote.append(' ', link('https://doi.org/10.5281/zenodo.15273072', 'Sun et al. (2025)'), ' · ');
  const full = element('a', t('Open species in the basin map'));
  full.href = `map.html?species=${encodeURIComponent(row.id)}`;
  mapNote.append(full);
  location.append(mapNote);
  if (row.ranges.length) {
    const more = element('details');
    more.append(element('summary', t('Modeled ecoregion records')), table([
      ['Ecoregion', entry => entry.basin_region],
      ['Modeled sub-basins', entry => entry.subbasin_count],
      ['Source', entry => link(entry.source_url, entry.source_locator)],
    ], row.ranges));
    location.append(more);
  }
  return location;
}

function references(row) {
  const aside = element('aside', null, 'profile-aside');
  aside.append(element('h2', t('Scientific references')));
  const list = element('ul');
  const bib = new Map();
  for (const ref of row.inventory) bib.set(ref.source_url, {title: 'Cowx et al. · Mekong Fish Species List', note: `${ref.source_locator} · ${ref.verification_status}`});
  for (const ref of row.profile?.references || []) bib.set(ref.url, ref);
  for (const record of row.locations) if (!bib.has(record.source_url)) bib.set(record.source_url, {title: record.waterbody, note: record.source_locator});
  if (row.fishbase) bib.set(row.fishbase.source_url, {title: 'FishBase · species summary', note: 'v24.07 snapshot · CC BY-NC 4.0 · specimen size and ecological fields are species-wide attributes.'});
  if (row.ranges.length) bib.set('https://doi.org/10.5281/zenodo.15273072', {title: 'Sun et al. · Mekong fish connectivity data', note: 'Modeled potential distribution attributed to ecoregions.'});
  if (row.photo) bib.set(row.photo.source, {title: t('Photograph source'), note: `${row.photo.credit} · ${row.photo.license}`});
  for (const [url, ref] of bib) {
    const bullet = element('li');
    bullet.append(link(url, ref.title), element('span', ref.note || '', 'subline'));
    list.append(bullet);
  }
  aside.append(list);
  return aside;
}

function drawProfile(row, release) {
  map?.remove();
  map = null;
  const p = row.profile || {};
  const main = element('div', null, `profile-hero${photoPath(row.photo) ? '' : ' without-photo'}`);
  const introduction = element('div');
  const title = element('h1', row.common || null);
  if (!row.common) title.append(element('i', row.scientific));
  introduction.append(title);
  if (row.common) {
    const name = element('p', null, 'species-scientific');
    name.append(element('i', row.scientific));
    introduction.append(name);
  }
  if (p.summary) introduction.append(element('p', p.summary, 'feature-lead'));
  introduction.append(element('p', `${row.nameStatus} · ${t('Catalog')} v${release.version}`, 'species-meta'));
  main.append(introduction);
  if (photoPath(row.photo)) main.append(figure(row));
  document.title = `${row.scientific} | Mekong River Research`;

  const body = element('div', null, 'profile-body');
  const article = element('article', null, 'profile-article');
  const identification = section('Identification');
  const taxonomy = [row.order, row.family, row.scientific, row.inventory[0]?.authority].filter(Boolean).join(' · ');
  identification.append(element('p', taxonomy || t('Taxonomic details are unavailable from this record.')));
  const names = row.names;
  if (names.length) {
    const namesPanel = element('details');
    namesPanel.append(element('summary', `${t('Local names')} · ${names.length}`), table([
      ['Country', name => t(countries[name.country] || name.country)],
      ['Language', name => t(marketLanguages[name.country] || name.language)],
      ['Local name', name => {
        const local = element('span', name.name);
        if (name.language) local.lang = name.language;
        return local;
      }],
      ['Source', name => link(name.source, name.provider ? `FishBase · Ref. ${name.sourceRef}` : t('Original source'))],
    ], names));
    identification.append(namesPanel);
  }
  const synonyms = p.synonyms || [];
  if (synonyms.length) {
    const historical = element('details');
    historical.append(element('summary', t('Historical names and synonyms')));
    const list = element('ul');
    for (const name of synonyms) {
      const entry = element('li');
      entry.append(element('i', name.name), name.note ? ` · ${name.note} ` : ' ', link(name.source, t('Source')));
      list.append(entry);
    }
    historical.append(list);
    identification.append(historical);
  }
  article.append(identification, locationSection(row));

  if ((row.habitat || row.fishbase?.habitat_types) && !p.habitat) {
    const habitat = section('Natural habitat');
    const context = row.habitat || [row.fishbase.habitat_types.replaceAll('|', ', '), row.fishbase.position].filter(Boolean).join(' · ');
    const paragraph = element('p', context);
    if (!row.habitat) paragraph.append(' · ', link(row.fishbase.source_url, 'FishBase'));
    habitat.append(paragraph);
    article.append(habitat);
  }
  for (const [key, heading] of traitFields) {
    if (!p[key]) continue;
    const detail = section(heading);
    detail.append(element('p', p[key]));
    article.append(detail);
  }
  if (row.fishbase) {
    const fb = row.fishbase;
    const physical = [
      ['Maximum length', fb.max_length_cm && `${fb.max_length_cm} cm ${fb.max_length_type || ''}`, fb.max_length_cm_ref_no],
      ['Maximum female length', fb.max_female_length_cm && `${fb.max_female_length_cm} cm ${fb.max_female_length_type || ''}`, fb.max_female_length_cm_ref_no],
      ['Maximum weight', fb.max_weight_g && `${fb.max_weight_g} g`, fb.max_weight_g_ref_no],
      ['Wild longevity', fb.wild_longevity_years && `${fb.wild_longevity_years} years`, fb.wild_longevity_years_ref_no],
      ['Captive longevity', fb.captive_longevity_years && `${fb.captive_longevity_years} years`, fb.captive_longevity_years_ref_no],
      ['Reported depth range', fb.depth_max_m && `${fb.depth_min_m}–${fb.depth_max_m} m`, fb.depth_ref_no],
    ].filter(([, value]) => value);
    if (physical.length) {
      const detail = section('Published species traits');
      detail.append(element('p', t('FishBase summary values describe the species across its range.')));
      detail.append(table([
        ['Trait', item => t(item[0])], ['Reported result', item => item[1]],
        ['Source', item => link(fb.source_url, `FishBase · Ref. ${item[2]}`)],
      ], physical));
      article.append(detail);
    }
  }
  const assessment = p.conservation || (row.inventory[0]?.conservation_status ? {
    status: row.inventory[0].conservation_status, source: row.inventory[0].source_url, context: 'Status as transcribed from the published checklist.',
  } : null);
  if (assessment) {
    const conservation = section('Conservation');
    const value = element('p', [assessment.status, assessment.year].filter(Boolean).join(' · '));
    value.append(' ', link(assessment.source, t('Assessment source')));
    if (assessment.context || assessment.note) value.append(element('span', assessment.context || assessment.note, 'subline'));
    conservation.append(value);
    article.append(conservation);
  }
  if (candidates.has(row.id)) {
    const cases = section('Related fish reports and monitoring');
    cases.append(element('p', t('Pla Khae is a local name in the case reports. The affected fish have no confirmed species-level link to this profile.')));
    const list = element('ul');
    for (const [href, name] of [['fish.html#visible-title','Read the case review'], ['fish-documentary.html#cases','Documented symptoms and laboratory findings'], ['./#water-quality','Water Quality']]) {
      const item = element('li');
      const a = element('a', t(name));
      a.href = href;
      item.append(a);
      list.append(item);
    }
    cases.append(list);
    article.append(cases);
  }
  const gaps = section('Evidence gaps');
  const more = element('details');
  const missing = traitFields.filter(([key]) => !p[key] && !(key === 'habitat' && (row.habitat || row.fishbase?.habitat_types)) && !(key === 'identification' && row.fishbase?.max_length_cm)).map(([, heading]) => t(heading));
  more.append(element('summary', t('Fields awaiting verified records')));
  const missingNames = Object.keys(marketLanguages).filter(code => !names.some(item => item.country === code)).map(code => t(marketLanguages[code]));
  if (missingNames.length) missing.push(`${t('Local names')}: ${missingNames.join(', ')}`);
  if (!assessment) missing.push(t('Conservation'));
  if (!photoPath(row.photo)) missing.push(t('Reuse-cleared photograph'));
  if (missing.length) {
    const list = element('ul');
    list.append(...missing.map(value => element('li', value)));
    more.append(list);
  }
  more.append(element('p', t('Only the traits documented by the cited sources are listed. Blank fields in the download represent missing evidence.')));
  gaps.append(more);
  article.append(gaps);
  body.append(article, references(row));
  root.replaceChildren(main, body);
}

let baseShapePromise;
function renderMap(row) {
  const output = byId('profile-map');
  baseShapePromise ??= fetchFile('data/map-boundaries.json').then(response => response.json());
  return Promise.all([baseShapePromise, readRegions()]).then(([geometry, regions]) => {
    if (!output.isConnected) return;
    if (!window.L) throw new Error('The map library could not load');
    map = L.map(output, {scrollWheelZoom: false, minZoom: 4});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      maxNativeZoom: 19,
    }).addTo(map);
    L.geoJSON(geometry.features.filter(feature => feature.properties.layer === 'basin'), {
      style: {fill: false, color: '#64748B', dashArray: '4 4', weight: 1.5},
      attribution: '<a href="https://datacatalog.worldbank.org/infrastructure-data/search/dataset/0041426/major-river-basins-of-the-world">World Bank</a>',
    }).addTo(map);
    const evidence = L.featureGroup().addTo(map);
    addSpeciesEvidence(evidence, row, regions);
    if (row.ranges.length) map.attributionControl.addAttribution('<a href="https://doi.org/10.5281/zenodo.15273072">Sun et al. / HydroBASINS</a>');
    const bounds = evidence.getBounds();
    map.fitBounds(bounds.isValid() ? bounds : [[9, 94], [34, 110]], {maxZoom: 9, padding: [20, 20]});
  }).catch(error => {
    console.error(error);
    output.replaceChildren(element('p', t('The map could not load. The source records remain available.'), 'empty'));
  });
}

loadSpecies().then(({index, release}) => {
  const row = index.get(requested);
  if (!row) {
    root.replaceChildren(element('h1', t('Species profile unavailable')), element('p', t('Use the fish catalog to find a published name.')));
    return;
  }
  function draw() {
    drawProfile(row, release);
    renderMap(row);
  }
  draw();
  document.addEventListener('mekong-language', draw);
}).catch(error => {
  console.error(error);
  root.replaceChildren(element('h1', t('Species profile unavailable')), element('p', t('The species catalog could not load.')));
});
