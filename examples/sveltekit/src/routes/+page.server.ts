import { genga } from '#lib/server/genga.ts';
import type { PageData, PostData } from '#lib/types.ts';

export async function load() {
  const [pages, posts] = await Promise.all([
    genga.listDocuments<PageData>('pages', { limit: 50 }),
    genga.listDocuments<PostData>('posts', { limit: 10 }),
  ]);
  return { pages: pages.documents, posts: posts.documents };
}
