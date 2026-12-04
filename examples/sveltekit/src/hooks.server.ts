import { gengaHandle } from '@genga-cms/sveltekit';
import { sequence } from '@sveltejs/kit/hooks';
import { genga } from '#lib/server/genga.ts';

export const handle = sequence(gengaHandle(genga));
