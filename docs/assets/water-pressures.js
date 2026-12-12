import {mapLink} from './atlas-data.js';
import {byId, element, fetchFile, link, options} from './common.js';
import {locale, t} from './language.js';

const json = async name => (await fetchFile('data/' + name + '.json')).json();
const localized = entry => entry[locale()] || entry.en;

export async function showPressures() {
  const topic = byId('pressure-topic'), content = byId('pressure-detail');
  try {
    const [examples, photos] = await Promise.all([json('pressure-examples'), json('pressure-photos')]);
    function draw() {
      const entry = examples.find(item => item.id === topic.value) || examples[0];
      const photo = photos[entry.id];
      const figure = element('figure', null, 'pressure-figure');
      const image = element('img');
      image.src = photo.src;
      image.alt = photo.caption;
      image.width = 900;
      image.height = 418;
      image.decoding = 'async';
      image.loading = 'lazy';
      const credit = element('figcaption');
      credit.append(element('span', photo.caption), ' · ', t(photo.image_role === 'context' ? 'pressure-context-photo' : 'atlas-photograph'),
        ' · ', link(photo.url, photo.credit), ' · ', link(photo.license_url, photo.license));
      figure.append(image, credit);
      image.addEventListener('error', () => {image.hidden = true;}, {once: true});
      const copy = element('div', null, 'pressure-copy');
      copy.append(element('h3', localized(entry.title)), element('p', localized(entry.pathway)), element('p', localized(entry.example), 'subline'));
      const refs = element('div', null, 'pressure-links');
      if (entry.feature_id) {
        const map = element('a', t('view-on-map'));
        map.href = mapLink(entry.feature_id);
        refs.append(map);
      }
      for (const source of entry.sources) refs.append(link(source.url, source.title));
      const reading = element('a', t('pressure-reading-open'));
      reading.href = 'pressure-references.html#' + encodeURIComponent(entry.id);
      refs.append(reading);
      copy.append(refs);
      content.replaceChildren(figure, copy);
    }
    function labels() {
      options(topic, examples.map(entry => [entry.id, localized(entry.title)]), {all: null});
      draw();
    }
    labels();
    topic.addEventListener('change', draw);
    document.addEventListener('mekong-language', labels);
  } catch (error) {
    console.error(error);
    content.replaceChildren(element('p', t('wq-load-error'), 'empty'));
  }
}
