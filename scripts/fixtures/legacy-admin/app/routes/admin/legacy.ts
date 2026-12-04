import { getGenga } from '../../.server/genga';

export function requireGenga() {
  const genga = getGenga();
  if (!genga) throw new Response('The CMS is off.', { status: 503 });
  return genga;
}
