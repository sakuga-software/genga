import { gengaEndpoint } from '@genga-cms/astro';
import type { APIRoute } from 'astro';
import { embedded } from '../../lib/genga';

export const prerender = false;

/** Embedded mode only: the admin app, the admin API and the media files. */
export const ALL: APIRoute = embedded ? gengaEndpoint(embedded) : () => new Response(null, { status: 404 });
