import { array, blocks, date, defineConfig, media, number, slug, tags, text, textarea, type FieldValues } from 'genga';
import { heroBlock } from './blocks/hero';
import { imageBlock } from './blocks/image';
import { quoteBlock } from './blocks/quote';
import { richTextBlock } from './blocks/rich-text';

const pageFields = {
  title: text({ label: 'Title', required: true, maxLength: 120 }),
  slug: slug({ label: 'Slug', from: 'title', required: true }),
  description: textarea({ label: 'Description', description: 'Shown by search engines.', maxLength: 300 }),
  body: blocks({ label: 'Content' }),
};

const postFields = {
  title: text({ label: 'Title', required: true, maxLength: 160 }),
  slug: slug({ label: 'Slug', from: 'title', required: true }),
  excerpt: textarea({ label: 'Excerpt', maxLength: 300, rows: 3 }),
  cover: media({ label: 'Cover image', accept: 'image' }),
  publishedDate: date({ label: 'Publication date', required: true }),
  readingTime: number({ label: 'Reading time', description: 'In minutes.', min: 1, integer: true }),
  tags: tags({ label: 'Tags' }),
  body: blocks({ label: 'Content' }),
  sources: array({
    label: 'Sources',
    itemLabel: 'Source',
    fields: {
      title: text({ label: 'Source title', required: true }),
      year: number({ label: 'Year', integer: true }),
    },
  }),
};

const siteFields = {
  tagline: text({ label: 'Tagline', maxLength: 160, defaultValue: 'A site made with Genga.' }),
};

export type PageData = FieldValues<typeof pageFields>;
export type SiteData = FieldValues<typeof siteFields>;
export type PostData = FieldValues<typeof postFields>;

export const gengaConfig = defineConfig({
  collections: {
    pages: {
      label: 'Pages',
      labelSingular: 'Page',
      titleField: 'title',
      path: (value) => `/${value}`,
      fields: pageFields,
    },
    posts: {
      label: 'Blog',
      labelSingular: 'Post',
      titleField: 'title',
      sortField: 'publishedDate',
      path: (value) => `/blog/${value}`,
      fields: postFields,
    },
  },
  globals: {
    site: { label: 'Site settings', fields: siteFields },
  },
  blocks: [heroBlock, richTextBlock, imageBlock, quoteBlock],
});
