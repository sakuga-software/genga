import { isRouteErrorResponse, useRouteError } from 'react-router';
import { adminPath } from '../../client/admin-path';
import { isLocale } from '../../i18n';
import { messages } from '../../i18n/admin';
import en from '../../i18n/locales/en/error.json';
import fr from '../../i18n/locales/fr/error.json';

const text = messages(en, fr);

export function AdminErrorPage() {
  const error = useRouteError();
  const payload = isRouteErrorResponse(error)
    ? (error.data as { message?: string; locale?: unknown } | string | null)
    : null;
  // The route modules send the admin locale with the error. The page reads it without a change of the shared locale.
  const t = text(payload && typeof payload === 'object' && isLocale(payload.locale) ? payload.locale : undefined);
  let status = 500;
  let message = t('unexpected');
  if (isRouteErrorResponse(error)) {
    status = error.status;
    message =
      (typeof payload === 'object' && payload?.message) ||
      (typeof payload === 'string' && payload) ||
      error.statusText ||
      message;
  }
  const title = status === 403 || status === 404 || status === 503 ? t(`titles.${status}`) : t('title');
  return (
    <main className="min-h-[60dvh] grid place-items-center px-4 py-16">
      <div className="max-w-md text-center">
        <p className="genga-mono text-sm text-[var(--genga-coral)]">{status}</p>
        <h1 className="genga-display text-3xl font-semibold mt-2">{title}</h1>
        <p className="mt-3 text-[var(--muted)]">{message}</p>
        <a href={adminPath()} className="mt-6 inline-block text-sm text-[var(--link)] underline underline-offset-4">
          {t('backToDashboard')}
        </a>
      </div>
    </main>
  );
}
