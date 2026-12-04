import { Blocks, usePreviewData } from '@genga-cms/react';
import { loadPage } from '@genga-cms/react-router';
import { data } from 'react-router';
import { blocks } from '../blocks';
import type { PageData } from '../genga.config';
import { getGenga } from '../.server/genga';
import type { Route } from './+types/page';

export async function loader({ request, params }: Route.LoaderArgs) {
  const genga = getGenga();
  if (!genga) throw data(null, { status: 404 });
  await genga.ready();
  return loadPage<PageData>(genga, request, 'pages', params.slug);
}

export function headers({ loaderHeaders, errorHeaders }: Route.HeadersArgs) {
  return errorHeaders ?? loaderHeaders;
}

function head({ title, description }: PageData) {
  return { title, meta: { description: description || null } };
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return [];
  const { title, meta: tags } = head(loaderData.doc.data);
  return [{ title }, ...(tags.description ? [{ name: 'description', content: tags.description }] : [])];
}

export default function Page({ loaderData }: Route.ComponentProps) {
  const { data: page } = usePreviewData(loaderData.doc, loaderData.preview, {
    head: (data) => head(data as PageData),
  });
  return (
    <article className="stack">
      <h1>{page.title}</h1>
      <Blocks blocks={page.body} registry={blocks} preview={loaderData.preview} />
    </article>
  );
}
