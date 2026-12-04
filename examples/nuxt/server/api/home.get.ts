import type { PageData, PostData } from '../../app/types';

/** The lists of the home page. The remote reads stay in the tag cache until a publish. */
export default defineEventHandler(async () => {
  const genga = await useGengaSource();
  const [pages, posts] = await Promise.all([
    genga.listDocuments<PageData>('pages', { limit: 50 }),
    genga.listDocuments<PostData>('posts', { limit: 10 }),
  ]);
  return { pages: pages.documents, posts: posts.documents };
});
