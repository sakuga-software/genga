/** The languages of the admin and of the messages of the admin API. */
export const LOCALES = ['en', 'fr'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

/** The labels of the language menu, each in its own language. */
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', fr: 'Français' };

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Reads a locale option. Throws on a value that Genga does not know. */
export function normalizeLocale(value: string | null | undefined, name = 'admin locale'): Locale {
  const locale = (value ?? '').trim().toLowerCase();
  if (!locale) return DEFAULT_LOCALE;
  if (!isLocale(locale)) throw new Error(`Genga: the ${name} "${value}" is not known. Use ${LOCALES.join(' or ')}.`);
  return locale;
}

/** The first language of an `Accept-Language` header that Genga knows, or `fallback`. */
export function localeFromHeader(header: string | null, fallback: Locale): Locale {
  if (!header) return fallback;
  const ranked = header
    .split(',')
    .map((part, index) => {
      const [tag, ...params] = part.trim().toLowerCase().split(';');
      const quality = params.find((param) => param.trim().startsWith('q='));
      return { language: tag.split('-')[0], q: quality ? Number(quality.trim().slice(2)) : 1, index };
    })
    .filter((item) => item.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  return (ranked.find((item) => isLocale(item.language))?.language as Locale | undefined) ?? fallback;
}

/** The BCP 47 tag for `Intl` and React Aria. */
export function intlLocale(locale: Locale): string {
  return locale === 'fr' ? 'fr-FR' : 'en-US';
}

/**
 * A message catalog: one object per language, with the same keys. The French catalog has the type
 * of the English one, so a missing key fails the typecheck. A message with values is a function.
 */
export type Catalog<T> = { en: T; fr: NoInfer<T> };
