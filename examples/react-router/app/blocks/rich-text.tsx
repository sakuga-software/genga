import { RichText, type BlockProps } from '@genga-cms/react';
import { defineBlock, richText } from 'genga';

export const richTextBlock = defineBlock({
  type: 'rich-text',
  label: 'Text',
  description: 'Headings, paragraphs, lists and links.',
  fields: { content: richText({ label: 'Content', required: true }) },
});

export function RichTextSection({ content }: BlockProps<typeof richTextBlock>) {
  return (
    <section className="block prose">
      <RichText value={content} />
    </section>
  );
}
