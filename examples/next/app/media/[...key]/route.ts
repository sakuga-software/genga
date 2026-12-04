import { gengaRoute } from '@genga-cms/next';
import { embeddedGenga } from '@/lib/genga';

export const { GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS } = gengaRoute(embeddedGenga);
