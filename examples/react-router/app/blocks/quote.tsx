import type { BlockProps } from '@genga-cms/react';
import { defineBlock, number, text, textarea } from 'genga';

export const quoteBlock = defineBlock({
  type: 'quote',
  label: 'Quote',
  fields: {
    quote: textarea({ label: 'Quote', required: true, rows: 3 }),
    author: text({ label: 'Author' }),
    year: number({ label: 'Year', integer: true }),
  },
});

export function Quote({ quote, author, year }: BlockProps<typeof quoteBlock>) {
  return (
    <figure className="block quote">
      <blockquote>
        <p>{quote}</p>
      </blockquote>
      {author && <figcaption>{year === null ? author : `${author}, ${year}`}</figcaption>}
    </figure>
  );
}
