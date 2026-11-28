import { IntlMessageFormat } from 'intl-messageformat';
import { intlLocale, type Locale } from './index';

/**
 * A locale file: nested objects of strings, as git8n and i18next read them. A text is an ICU
 * message: `{name}`, `{count, plural, one {# file} other {# files}}`, `{n, number}`.
 */
export type LocaleTree = { readonly [key: string]: string | LocaleTree };

/** The dotted keys of the texts of a locale file: `{"save": {"done": "…"}}` gives `save.done`. */
export type MessageKey<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${MessageKey<T[K]>}`;
}[keyof T & string];

export type MessageValues = Record<string, string | number | null | undefined>;

/** Gives the text of `key` in the language of the translator, with its values. */
export type Translate<T> = (key: MessageKey<T>, values?: MessageValues) => string;

function lookup(tree: LocaleTree, key: string): string | undefined {
  let node: string | LocaleTree | undefined = tree;
  for (const part of key.split('.')) {
    if (node === undefined || typeof node === 'string') return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}

const compiled = new Map<string, IntlMessageFormat>();

/** Formats one ICU message, or gives null when it does not parse or lacks a value. */
function tryFormat(message: string, locale: Locale, values?: MessageValues): string | null {
  const cacheKey = `${locale}\u0000${message}`;
  let format = compiled.get(cacheKey);
  if (!format) {
    try {
      format = new IntlMessageFormat(message, intlLocale(locale));
    } catch {
      return null;
    }
    compiled.set(cacheKey, format);
  }
  try {
    return String(format.format(values as Record<string, string | number>));
  } catch {
    return null;
  }
}

/** Formats one ICU message. A message that does not parse, or lacks a value, gives its own text. */
export function formatMessage(message: string, locale: Locale, values?: MessageValues): string {
  return tryFormat(message, locale, values) ?? message;
}

/**
 * The translator of one locale file in every language. A key that a target language does not
 * hold, or holds as an empty text, takes the English text: English is the source.
 */
export function createCatalog<T extends LocaleTree>(
  source: T,
  targets: Partial<Record<Exclude<Locale, 'en'>, LocaleTree>>,
): (locale: Locale) => Translate<T> {
  const translators = new Map<Locale, Translate<T>>();
  return (locale) => {
    let translate = translators.get(locale);
    if (!translate) {
      const target = locale === 'en' ? undefined : targets[locale];
      translate = (key, values) => {
        const translated = target ? lookup(target, key) : undefined;
        if (translated) {
          const formatted = tryFormat(translated, locale, values);
          if (formatted !== null) return formatted;
        }
        return formatMessage(lookup(source, key) ?? key, 'en', values);
      };
      translators.set(locale, translate);
    }
    return translate;
  };
}
