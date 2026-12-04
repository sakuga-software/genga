import { gengaResourceRoute } from '@genga-cms/react-router';
import { getGenga } from '../.server/genga';

/** Every Genga path: the admin app, the admin API, the media files, MCP and its OAuth metadata. */
const genga = gengaResourceRoute(getGenga, {
  unavailable: () =>
    new Response('The CMS is off: DATABASE_URL is not set.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
    }),
});

// React Router removes `loader` and `action` from the browser build: they must not be destructured.
export const loader = genga.loader;
export const action = genga.action;
