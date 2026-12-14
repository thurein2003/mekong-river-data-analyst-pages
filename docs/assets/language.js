import { translations } from './translations.js';
import { chinese } from './translations-zh.js';
import { pathologyTranslations } from './pathology-translations.js';
import { atlasTranslations } from './atlas-translations.js';
import { loricariidTranslations } from './loricariid-translations.js';
import { waterTranslations } from './water-translations.js';
import { atlasIntegrationTranslations } from './atlas-integration-translations.js';
import { resourceTranslations } from './resource-translations.js';

const key = 'mekong-language';
const locales = {en: 'en', my: 'my', th: 'th', zh: 'zh-Hans'};
let language = 'en';
try { language = localStorage.getItem(key) || 'en'; } catch { /* Local storage can be disabled. */ }
if (!(language in locales)) language = 'en';

export const t = value => resourceTranslations[value]?.[language] || atlasIntegrationTranslations[value]?.[language] || waterTranslations[value]?.[language] ||
  loricariidTranslations[value]?.[language] || atlasTranslations[value]?.[language] || pathologyTranslations[value]?.[language] ||
  (language === 'zh' ? chinese[value] : translations[value]?.[language]) || atlasIntegrationTranslations[value]?.en || value;
export const locale = () => locales[language];

function apply() {
  document.documentElement.lang = locale();
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  for (const node of document.querySelectorAll('[data-placeholder]')) node.placeholder = t(node.dataset.placeholder);
  for (const node of document.querySelectorAll('[data-alt]')) node.alt = t(node.dataset.alt);
  for (const node of document.querySelectorAll('[data-i18n-aria]')) node.setAttribute('aria-label', t(node.dataset.i18nAria));
  for (const button of document.querySelectorAll('[data-language]')) button.setAttribute('aria-pressed', String(button.dataset.language === language));
  const heading = document.querySelector('h1[data-i18n]');
  if (heading) document.title = heading.textContent;
  for (const summary of document.querySelectorAll('[data-translated-summary]')) summary.hidden = language === 'en';
}

function setup() {
  const tags = 'a,h1,h2,h3,nav a,.button,.main-nav a,.eyebrow,summary,.filter-label,.site-lead,.question,.introduction,.brand-subtitle,legend,.style-option,.map-label,.status-copy,.chart-method';
  for (const node of document.querySelectorAll(tags)) {
    if (!node.hasAttribute('data-i18n') && !node.children.length && (Object.hasOwn(translations, node.textContent.trim()) || Object.hasOwn(chinese, node.textContent.trim()))) {
      node.dataset.i18n = node.textContent.trim();
    }
  }
  for (const button of document.querySelectorAll('[data-language]')) {
    button.addEventListener('click', () => {
      language = button.dataset.language;
      try { localStorage.setItem(key, language); } catch { /* The current page still translates. */ }
      apply();
      document.dispatchEvent(new Event('mekong-language'));
    });
  }
  apply();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup, {once: true});
else setup();
