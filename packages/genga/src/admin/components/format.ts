import { adminIntlLocale, adminLocale } from '../../i18n/admin';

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

const BYTE_UNITS = { en: ['B', 'KB', 'MB'], fr: ['o', 'Ko', 'Mo'] } as const;

export function formatBytes(size: number) {
  const [byte, kilo, mega] = BYTE_UNITS[adminLocale()];
  if (size < 1024) return `${formatNumber(size)} ${byte}`;
  if (size < 1024 * 1024) return `${formatNumber(Math.round(size / 1024))} ${kilo}`;
  return `${formatNumber(size / 1024 / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${mega}`;
}
