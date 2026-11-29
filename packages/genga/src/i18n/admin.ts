import { createCatalog, type LocaleTree, type Translate } from './catalog';
import { DEFAULT_LOCALE, intlLocale, isLocale, type Locale } from './index';

const STORAGE_KEY = 'genga-admin-locale';

let configured: Locale = DEFAULT_LOCALE;
let chosen: Locale | null = null;

/**
 * Sets the language of the config (`adminLocale`). The pages call it with their loader data, as
 * they call `setAdminPath`. The value is the same for every request, so a server render can share it.
 */
export function setConfiguredLocale(locale: Locale) {
  configured = locale;
}

/** The language of the admin: the choice of the person in the admin app, else the config. */
export function adminLocale(): Locale {
  return chosen ?? configured;
}

/** The BCP 47 tag of the language of the admin, for `Intl` and React Aria. */
export function adminIntlLocale(): string {
  return intlLocale(adminLocale());
}

/**
 * The translator of one locale file of the admin. Call the result at render time, not at import:
 * the language is known only after the first loader data. `locale` overrides the language.
 */
export function messages<T extends LocaleTree>(source: T, fr: LocaleTree): (locale?: Locale) => Translate<T> {
  const catalog = createCatalog(source, { fr });
  return (locale) => catalog(locale ?? adminLocale());
}

/**
 * Reads the choice of the person from the browser. Only the admin app calls it: the route modules
 * render on the server, which cannot read it.
 */
export function restoreChosenLocale() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    chosen = isLocale(stored) ? stored : null;
  } catch {
    chosen = null;
  }
}

let storageWorks: boolean | null = null;

/** True when the browser can keep a choice of language. The first call tests the storage once. */
export function canChooseLocale(): boolean {
  if (storageWorks === null) {
    try {
      localStorage.setItem(`${STORAGE_KEY}-check`, '1');
      localStorage.removeItem(`${STORAGE_KEY}-check`);
      storageWorks = true;
    } catch {
      storageWorks = false;
    }
  }
  return storageWorks;
}

/** Keeps the choice in the browser and loads the page again in that language. */
export function chooseLocale(locale: Locale) {
  localStorage.setItem(STORAGE_KEY, locale);
  window.location.reload();
}
