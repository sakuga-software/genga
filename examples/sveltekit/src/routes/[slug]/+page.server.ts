import { loadPage } from '@genga-cms/sveltekit';
import { genga } from '#lib/server/genga.ts';
import type { PageData } from '#lib/types.ts';

export const load = (event) => loadPage<PageData>(event, genga, 'pages', event.params.slug);
