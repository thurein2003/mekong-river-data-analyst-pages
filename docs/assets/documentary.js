import {byId, count, countries, element, fetchFile, link, options, parseCSV, recordsFor, releaseInfo, tablePanel} from './common.js';
import {plot, showFailure, startFish, startWater} from './charts.js';

async function startMap() {
  const [rows, borders] = await Promise.all([
    fetchFile('data/documentary-localities.csv').then(async response => parseCSV(await response.text())),
    fetchFile('data/documentary-boundaries.json').then(response => response.json()),
  ]);
  const country = byId('map-country');
  options(country, [...new Set(rows.map(row => row.country_code))].map(code => [code, countries[code]]), {all: 'All mapped countries'});
  const show = tablePanel(byId('map-table'), byId('map-pagination'), [
    ['Voucher', row => row.voucher],
    ['Site', row => row.site],
    ['Country', row => countries[row.country_code]],
    ['Collection date', row => row.collection_date],
    ['Coordinates as published', row => row.coordinates_as_reported],
    ['Source', row => link(row.source_url, row.source_locator)],
  ]);

  function draw() {
    const selected = rows.filter(row => !country.value || row.country_code === country.value);
    const dates = selected.map(row => row.collection_date).sort();
    const span = dates.length ? ` · ${dates[0]} to ${dates.at(-1)}` : '';
    byId('map-count').textContent = `${count(selected.length)} published voucher localities${span}`;
    const lines = {type: 'scatter', mode: 'lines', x: borders.longitude, y: borders.latitude, line: {width: 1, color: '#c7b9bd'}, hoverinfo: 'skip'};
    const points = {
      type: 'scatter', mode: 'markers',
      x: selected.map(row => Number(row.longitude)), y: selected.map(row => Number(row.latitude)),
      marker: {size: 12, color: '#991b34', line: {width: 2, color: 'white'}},
      customdata: selected.map(row => [row.site, row.voucher, row.collection_date, row.coordinates_as_reported]),
      hovertemplate: '%{customdata[0]}<br>%{customdata[1]} · %{customdata[2]}<br>%{customdata[3]}<extra></extra>',
    };
    plot('map', [lines, points], {
      height: 390, dragmode: 'pan', margin: {l: 48, r: 22, t: 16, b: 42},
      plot_bgcolor: '#fbf7f8',
      xaxis: {range: [98.1, 107.4], title: {text: 'Longitude (°E)'}, gridcolor: '#f1e9ec', constrain: 'domain'},
      yaxis: {range: [14.5, 22.7], title: {text: 'Latitude (°N)'}, gridcolor: '#f1e9ec', scaleanchor: 'x', scaleratio: 1, constrain: 'domain'},
    });
    show(selected);
  }
  byId('map-filters').addEventListener('submit', event => event.preventDefault());
  country.addEventListener('change', draw);
  draw();
}

async function startReleaseCharts() {
  const release = await releaseInfo();
  const sections = {
    water: rows => startWater(rows.filter(row => row.analyte_normalized === 'arsenic'), release),
    fish: rows => startFish(rows.filter(row => row.event_type === 'visible_abnormality'), release),
  };
  await Promise.allSettled(Object.entries(sections).map(async ([section, start]) => {
    try {
      start(await recordsFor(release, section));
    } catch (error) {
      console.error(error);
      showFailure(section);
    }
  }));
}

await Promise.allSettled([
  startMap().catch(error => {
    console.error(error);
    byId('map-count').textContent = 'Voucher locations could not load.';
    const empty = byId('map-empty');
    empty.replaceChildren(element('span', 'The published voucher localities are available in the '), link('https://treatment.plazi.org/id/0E51927E-FFF0-7000-95B9-FD23B2DAF8F9', 'species description'), '.');
    empty.hidden = false;
  }),
  startReleaseCharts().catch(error => {
    console.error(error);
    for (const section of ['fish', 'water']) showFailure(section);
  }),
]);
