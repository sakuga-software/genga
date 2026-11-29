import type { Locale } from '../i18n';
import { render, renderIssue, text, type LocalText } from '../i18n/messages';

function renderDetails(details: unknown, locale: Locale): unknown {
  if (!Array.isArray(details)) return details;
  return details.map((issue: unknown) =>
    issue && typeof issue === 'object' && typeof (issue as { message?: unknown }).message === 'string'
      ? { ...issue, message: renderIssue((issue as { message: string }).message, locale) }
      : issue,
  );
}

export class GengaError extends Error {
  /** The message for the reader in another language. Null for a message that exists in English only. */
  readonly text: LocalText | null;
  /** The details in English. The messages of validation issues are text, never keys. */
  readonly details?: unknown;
  readonly #keyedDetails: unknown;

  constructor(
    readonly status: number,
    readonly code: string,
    message: string | LocalText,
    details?: unknown,
  ) {
    super(typeof message === 'string' ? message : render(message, 'en'));
    this.name = 'GengaError';
    this.text = typeof message === 'string' ? null : message;
    this.#keyedDetails = details;
    this.details = details === undefined ? undefined : renderDetails(details, 'en');
  }

  /** The message in `locale`. The `message` property is in English. */
  localized(locale: Locale): string {
    return this.text ? render(this.text, locale) : this.message;
  }

  /** The details in `locale`: the messages of validation issues are translated. */
  localizedDetails(locale: Locale): unknown {
    return this.#keyedDetails === undefined ? null : renderDetails(this.#keyedDetails, locale);
  }
}

export const notFound = (message: string | LocalText = text('notFound')) => new GengaError(404, 'not_found', message);
export const forbidden = (message: string | LocalText = text('forbidden')) => new GengaError(403, 'forbidden', message);
export const badRequest = (message: string | LocalText, details?: unknown) =>
  new GengaError(400, 'bad_request', message, details);

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
}
