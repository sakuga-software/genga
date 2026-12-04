import { Blocks, usePreviewData } from '@genga-cms/react';
import { loadPage } from '@genga-cms/react-router';
import { data } from 'react-router';
import { blocks } from '../blocks';
import type { PostData } from '../genga.config';
import { getGenga } from '../.server/genga';
import type { Route } from './+types/post';

export async function loader({ request, params }: Route.LoaderArgs) {
  const genga = getGenga();
  if (!genga) throw data(null, { status: 404 });
  await genga.ready();
  return loadPage<PostData>(genga, request, 'posts', params.slug);
}

export function headers({ loaderHeaders, errorHeaders }: Route.HeadersArgs) {
  return errorHeaders ?? loaderHeaders;
}

function head({ title, excerpt }: PostData) {
  return { title, meta: { description: excerpt || null } };
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return [];
  const { title, meta: tags } = head(loaderData.doc.data);
  return [{ title }, ...(tags.description ? [{ name: 'description', content: tags.description }] : [])];
}

export default function Post({ loaderData }: Route.ComponentProps) {
  const { data: post } = usePreviewData(loaderData.doc, loaderData.preview, {
    head: (data) => head(data as PostData),
  });
  return (
    <article className="stack">
      <header>
        {post.publishedDate && <time dateTime={post.publishedDate}>{post.publishedDate}</time>}
        <h1>{post.title}</h1>
        {post.excerpt && <p className="lead">{post.excerpt}</p>}
      </header>
      {post.cover && (
        <img
          className="cover"
          src={post.cover.url}
          alt={post.cover.alt}
          width={post.cover.width ?? undefined}
          height={post.cover.height ?? undefined}
        />
      )}
      <Blocks blocks={post.body} registry={blocks} preview={loaderData.preview} />
      {post.tags.length > 0 && <p className="tags">{post.tags.join(' · ')}</p>}
    </article>
  );
}
