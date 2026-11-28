import { adminIntlLocale, messages } from '../../i18n/admin';
import en from '../../i18n/locales/en/format.json';
import fr from '../../i18n/locales/fr/format.json';

const formats = new Map<string, { dateTime: Intl.DateTimeFormat; date: Intl.DateTimeFormat }>();

function formatsOf(locale: string) {
  let found = formats.get(locale);
  if (!found) {
    found = {
      dateTime: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
      date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }),
    };
    formats.set(locale, found);
  }
  return found;
}

export function formatDateTime(value: string | null | undefined) {
  return value ? formatsOf(adminIntlLocale()).dateTime.format(new Date(value)) : '—';
}

export function formatDate(value: string | null | undefined) {
  return value ? formatsOf(adminIntlLocale()).date.format(new Date(value)) : '—';
}

export function formatTime(value: Date) {
  return value.toLocaleTimeString(adminIntlLocale());
}

export function formatNumber(value: number, options?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(adminIntlLocale(), options).format(value);
}

const text = messages(en, fr);

export function formatBytes(size: number) {
  const t = text();
  if (size < 1024) return t('bytes', { size });
  if (size < 1024 * 1024) return t('kilobytes', { size: Math.round(size / 1024) });
  return t('megabytes', { size: Math.round((size / 1024 / 1024) * 10) / 10 });
}
