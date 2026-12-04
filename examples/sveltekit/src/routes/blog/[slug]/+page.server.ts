import { loadPage } from '@genga-cms/sveltekit';
import { genga } from '#lib/server/genga.ts';
import type { PostData } from '#lib/types.ts';

export const load = (event) => loadPage<PostData>(event, genga, 'posts', event.params.slug);
