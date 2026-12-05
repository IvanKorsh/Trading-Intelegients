import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// UK Locales
import ukCommon from './locales/uk/common.json';
import ukAnalytics from './locales/uk/analytics.json';
import ukJournal from './locales/uk/journal.json';
import ukImport from './locales/uk/import.json';
import ukAi from './locales/uk/ai.json';
import ukEditor from './locales/uk/editor.json';
import ukReview from './locales/uk/review.json';
import ukWorkspace from './locales/uk/workspace.json';

// EN Locales
import enCommon from './locales/en/common.json';
import enAnalytics from './locales/en/analytics.json';
import enJournal from './locales/en/journal.json';
import enImport from './locales/en/import.json';
import enAi from './locales/en/ai.json';
import enEditor from './locales/en/editor.json';
import enReview from './locales/en/review.json';
import enWorkspace from './locales/en/workspace.json';

export const LOCALE_STORAGE_KEY = 'trading_intel_locale';

// Read saved locale or default to Ukrainian 'uk'
export const getInitialLocale = (): 'uk' | 'en' => {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'en' || saved === 'en-US') return 'en';
    return 'uk';
  } catch {
    return 'uk';
  }
};

const initialLocale = getInitialLocale();

i18n
  .use(initReactI18next)
  .init({
    resources: {
      uk: {
        common: ukCommon,
        analytics: ukAnalytics,
        journal: ukJournal,
        import: ukImport,
        ai: ukAi,
        editor: ukEditor,
        review: ukReview,
        workspace: ukWorkspace,
      },
      en: {
        common: enCommon,
        analytics: enAnalytics,
        journal: enJournal,
        import: enImport,
        ai: enAi,
        editor: enEditor,
        review: enReview,
        workspace: enWorkspace,
      },
    },
    lng: initialLocale,
    fallbackLng: 'uk',
    defaultNS: 'common',
    ns: [
      'common',
      'analytics',
      'journal',
      'import',
      'ai',
      'editor',
      'review',
      'workspace',
    ],
    interpolation: {
      escapeValue: false, // React already prevents XSS
    },
  });

// Keep document.documentElement.lang and localStorage in sync
if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLocale;
}

i18n.on('languageChanged', (lng) => {
  try {
    const normalized = lng.startsWith('en') ? 'en' : 'uk';
    localStorage.setItem(LOCALE_STORAGE_KEY, normalized);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = normalized;
    }
  } catch (e) {
    console.warn('Failed to persist locale to localStorage:', e);
  }
});

export default i18n;
