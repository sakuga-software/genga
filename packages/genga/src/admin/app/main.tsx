import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { setAdminPath, adminPath } from '../../client/admin-path';
import { I18nProvider } from 'react-aria';
import { isLocale } from '../../i18n';
import { AdminHostContext } from '../host';
import { adminIntlLocale, adminLocale, restoreChosenLocale, setConfiguredLocale } from '../../i18n/admin';
import { adminRoutes } from './routes';

const meta = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content;
setAdminPath(meta('genga-admin-path') ?? '/admin');
const configured = meta('genga-admin-locale');
if (isLocale(configured)) setConfiguredLocale(configured);
restoreChosenLocale();
document.documentElement.lang = adminLocale();

const router = createBrowserRouter(adminRoutes(adminPath()));
const root = document.getElementById('genga-admin');
if (!root) throw new Error('Genga: the admin page has no #genga-admin element.');

createRoot(root).render(
  <StrictMode>
    <AdminHostContext.Provider value="app">
      <I18nProvider locale={adminIntlLocale()}>
        <RouterProvider router={router} />
      </I18nProvider>
    </AdminHostContext.Provider>
  </StrictMode>,
);
