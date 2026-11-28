import { isRouteErrorResponse, useRouteError } from 'react-router';
import { adminPath } from '../../client/admin-path';
import { isLocale } from '../../i18n';
import { messages, setConfiguredLocale } from '../../i18n/admin';

const text = messages<{
  titles: Record<number, string>;
  title: string;
  unexpected: string;
  backToDashboard: string;
}>({
  en: {
    titles: { 503: 'CMS unavailable', 404: 'Not found', 403: 'Access denied' },
    title: 'Error',
    unexpected: 'An unexpected error occurred.',
    backToDashboard: 'Back to the dashboard',
  },
  fr: {
    titles: { 503: 'CMS indisponible', 404: 'Introuvable', 403: 'Accès refusé' },
    title: 'Erreur',
    unexpected: 'Une erreur inattendue est survenue.',
    backToDashboard: 'Retour au tableau de bord',
  },
});

export function AdminErrorPage() {
  const error = useRouteError();
  const payload = isRouteErrorResponse(error)
    ? (error.data as { message?: string; locale?: unknown } | string | null)
    : null;
  // The route modules send the admin locale with the error: a server render must not keep the language of another request.
  if (payload && typeof payload === 'object' && isLocale(payload.locale)) setConfiguredLocale(payload.locale);
  const t = text();
  let status = 500;
  let message = t.unexpected;
  if (isRouteErrorResponse(error)) {
    status = error.status;
    message =
      (typeof payload === 'object' && payload?.message) ||
      (typeof payload === 'string' && payload) ||
      error.statusText ||
      message;
  }
  const title = t.titles[status] ?? t.title;
  return (
    <main className="min-h-[60dvh] grid place-items-center px-4 py-16">
      <div className="max-w-md text-center">
        <p className="genga-mono text-sm text-[var(--genga-coral)]">{status}</p>
        <h1 className="genga-display text-3xl font-semibold mt-2">{title}</h1>
        <p className="mt-3 text-[var(--muted)]">{message}</p>
        <a href={adminPath()} className="mt-6 inline-block text-sm text-[var(--link)] underline underline-offset-4">
          {t.backToDashboard}
        </a>
      </div>
    </main>
  );
}
