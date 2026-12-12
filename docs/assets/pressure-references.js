import {byId, element, fetchFile, link} from './common.js';
import {locale, t} from './language.js';

const data = name => fetchFile('data/' + name + '.json').then(response => response.json());
const contents = byId('pressure-reading-topics');
const reading = byId('pressure-reading-list');

function citation(reference) {
  const item = element('li');
  const title = link(reference.read_url || reference.url, reference.title);
  item.lang = reference.language || 'en';
  if (title instanceof HTMLAnchorElement) title.lang = item.lang;
  item.append(title);
  const credit = [reference.publisher, reference.year].filter(Boolean).join(' · ');
  if (credit) item.append(element('p', credit, 'pressure-reading-credit'));
  if (reference.note) {
    const note = element('p', reference.note, 'pressure-reading-note');
    note.lang = 'en';
    item.append(note);
  }
  return item;
}

try {
  const [examples, references, photos] = await Promise.all([
    data('pressure-examples'), data('pressure-reference-details'), data('pressure-photos'),
  ]);
  function render() {
    const chapters = [], index = [];
    for (const example of examples) {
      const title = example.title[locale()] || example.title.en;
      const topicLink = element('a', title);
      topicLink.href = '#' + example.id;
      const indexEntry = element('li');
      indexEntry.append(topicLink);
      index.push(indexEntry);

      const chapter = element('section', null, 'pressure-reading-topic');
      chapter.id = example.id;
      chapter.append(element('h2', title));
      const citations = element('ul', null, 'pressure-reading-citations');
      const documents = [
        ...example.sources.map(source => ({...source, ...references.sources[source.url]})),
        ...(references.additional[example.id] || []),
      ];
      citations.append(...documents.map(citation));
      chapter.append(citations);
      const photo = photos[example.id];
      if (photo) {
        const credit = element('p', null, 'pressure-reading-photo');
        credit.append(t(photo.image_role === 'context' ? 'pressure-context-photo' : 'atlas-photograph'), ' · ',
          link(photo.url, photo.caption), ' · ', photo.credit, ' · ', link(photo.license_url, photo.license));
        chapter.append(credit);
      }
      chapters.push(chapter);
    }
    contents.replaceChildren(...index);
    reading.replaceChildren(...chapters);
  }
  render();
  document.addEventListener('mekong-language', render);
  const direct = examples.find(example => '#' + example.id === location.hash);
  if (direct) byId(direct.id).scrollIntoView();
} catch (error) {
  console.error(error);
  const message = element('p', t('pressure-reading-unavailable'));
  message.dataset.i18n = 'pressure-reading-unavailable';
  const fallback = element('a', t('resources-library'));
  fallback.href = 'sources.html?topic=pressures';
  reading.replaceChildren(message, fallback);
}
