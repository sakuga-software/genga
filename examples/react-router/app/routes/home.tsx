import { Link } from 'react-router';
import type { PageData, PostData, SiteData } from '../genga.config';
import { getGenga } from '../.server/genga';
import type { Route } from './+types/home';

export async function loader() {
  const genga = getGenga();
  if (!genga) return { enabled: false, tagline: null, pages: [], posts: [] };
  await genga.ready();
  const [pages, posts, site] = await Promise.all([
    genga.listDocuments<PageData>('pages', { limit: 100 }),
    genga.listDocuments<PostData>('posts', { limit: 10 }),
    genga.getGlobal<SiteData>('site'),
  ]);
  return {
    enabled: true,
    tagline: site?.data.tagline ?? null,
    pages: pages.documents.map(({ data }) => ({ slug: data.slug, title: data.title })),
    posts: posts.documents.map(({ data }) => ({ slug: data.slug, title: data.title, excerpt: data.excerpt })),
  };
}

export const meta = () => [{ title: 'Genga example' }];

export default function Home({ loaderData }: Route.ComponentProps) {
  const { enabled, tagline, pages, posts } = loaderData;
  return (
    <div className="stack">
      <h1>Genga example</h1>
      {tagline && <p>{tagline}</p>}
      {!enabled && (
        <p className="note">
          The CMS is off. Set <code>DATABASE_URL</code> and restart the server.
        </p>
      )}
      {enabled && pages.length + posts.length === 0 && (
        <p className="note">
          Nothing is published yet. Open <a href="/admin">the admin</a> to write a page or a post.
        </p>
      )}
      {pages.length > 0 && (
        <section aria-labelledby="pages-heading">
          <h2 id="pages-heading">Pages</h2>
          <ul>
            {pages.map((page) => (
              <li key={page.slug}>
                <Link to={`/${page.slug}`}>{page.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {posts.length > 0 && (
        <section aria-labelledby="posts-heading">
          <h2 id="posts-heading">Blog</h2>
          <ul className="posts">
            {posts.map((post) => (
              <li key={post.slug}>
                <Link to={`/blog/${post.slug}`}>{post.title}</Link>
                {post.excerpt && <p>{post.excerpt}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
