import { createCatalog, type LocaleTree, type Translate } from './catalog';
import type { Locale } from './index';
import en from './locales/en/server.json';
import fr from './locales/fr/server.json';

// The key type stays `string`: a type from the JSON files would put the files in the declarations of
// the package. `test/catalog.test.ts` checks each key that the code names.
const catalog = createCatalog<LocaleTree>(en, { fr }) as (locale: Locale) => Translate<Record<string, string>>;

export type ServerMessageKey = string;

/** A value of a server message: text, a number, or another message rendered in the same language. */
export type LocalValue = string | number | LocalText;

/** A message of the server that each exit renders in the language of its reader. */
export type LocalText = { readonly key: ServerMessageKey; readonly values?: Readonly<Record<string, LocalValue>> };

export function text(key: ServerMessageKey, values?: Record<string, LocalValue>): LocalText {
  return { key, values };
}

export function render(message: LocalText, locale: Locale): string {
  const values: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(message.values ?? {})) {
    values[name] = typeof value === 'object' ? render(value, locale) : value;
  }
  return catalog(locale)(message.key, values);
}

const ISSUE_PREFIX = 'genga:';

/** A zod issue message that carries a message key. The exits render it with `renderIssue`. */
export function issueText(key: ServerMessageKey, values?: Record<string, LocalValue>): string {
  return `${ISSUE_PREFIX}${JSON.stringify({ key, values })}`;
}

/** Renders an issue message of `issueText`. Any other message (a default zod message) stays as it is. */
export function renderIssue(message: string, locale: Locale): string {
  if (!message.startsWith(ISSUE_PREFIX)) return message;
  try {
    const parsed = JSON.parse(message.slice(ISSUE_PREFIX.length)) as LocalText;
    if (typeof parsed?.key !== 'string' || !(parsed.key in (en as LocaleTree))) return message;
    return render(parsed, locale);
  } catch {
    return message;
  }
}
