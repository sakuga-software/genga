import type { RichTextDoc } from 'genga';
import type { PublicDocument } from 'genga/remote';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Blocks, defineBlockComponents, RichText, usePreviewData } from '../src';

const config = {
  blocks: [
    { type: 'hero', label: 'Hero', fields: {} },
    { type: 'quote', label: 'Quote', fields: {} },
  ],
};

function Hero({ title }: { title: string }) {
  return <h2>{title}</h2>;
}

const hero = { _id: 'b1', _type: 'hero', title: 'Saved title' };
const quote = { _id: 'b2', _type: 'quote' };

describe('defineBlockComponents', () => {
  it('refuses a key that is not a block type', () => {
    expect(() => defineBlockComponents(config, { heroo: Hero })).toThrow('"heroo" is not a block type');
  });

  it('returns the components, frozen', () => {
    const registry = defineBlockComponents(config, { hero: Hero });
    expect(registry.hero).toBe(Hero);
    expect(Object.isFrozen(registry)).toBe(true);
  });
});

describe('Blocks', () => {
  it('renders the blocks in order with their type, and skips a block without a component', () => {
    const html = renderToString(<Blocks blocks={[hero, quote]} registry={{ hero: Hero }} />);
    expect(html).toContain('<h2>Saved title</h2>');
    expect(html).toContain('data-genga-block-type="hero"');
    expect(html).not.toContain('data-genga-block-id');
    expect(html).not.toContain('quote');
  });

  it('marks each block for the editor in a preview, and names a block without a component', () => {
    const html = renderToString(<Blocks blocks={[hero, quote]} registry={{ hero: Hero }} preview />);
    expect(html).toContain('data-genga-block="0"');
    expect(html).toContain('data-genga-block-id="b1"');
    expect(html).toContain('data-genga-block-missing="">No component for the block “<!-- -->quote');
  });

  it('renders nothing for an empty list', () => {
    expect(renderToString(<Blocks blocks={[]} registry={{}} />)).toBe('');
    expect(renderToString(<Blocks blocks={null} registry={{}} />)).toBe('');
  });

  it('does not read a block type from the prototype of the registry', () => {
    const html = renderToString(<Blocks blocks={[{ _id: 'b3', _type: 'toString' }]} registry={{}} />);
    expect(html).toBe('<div></div>');
  });
});

describe('RichText', () => {
  const doc = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Read ' },
          { type: 'text', text: 'this', marks: [{ type: 'link', attrs: { href: 'https://example.com' } }] },
          { type: 'text', text: ' and ' },
          { type: 'text', text: 'that', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
        ],
      },
    ],
    html: '<script>ignored</script>',
  } as RichTextDoc & { html: string };

  it('renders the JSON, drops unsafe links and ignores the html of the public shape', () => {
    const html = renderToString(<RichText value={doc} className="prose" />);
    expect(html).toContain('<div class="prose"><p>Read <a href="https://example.com" target="_blank"');
    expect(html).toMatch(/ and (<!-- -->)?that<\/p>/);
    expect(html).not.toContain('script');
    expect(html).not.toContain('javascript:');
  });

  it('renders nothing without content', () => {
    expect(renderToString(<RichText value={null} />)).toBe('');
    expect(renderToString(<RichText value={{ type: 'doc', content: [] }} />)).toBe('');
  });
});

describe('usePreviewData', () => {
  const doc: PublicDocument<{ title: string }> = {
    id: 'd1',
    collection: 'posts',
    slug: 'hello',
    path: '/blog/hello',
    versionId: 'v1',
    publishedAt: null,
    data: { title: 'Published' },
  };

  function Title({ preview }: { preview: boolean }) {
    return <h1>{usePreviewData(doc, preview).data.title}</h1>;
  }

  it('gives the document on the server, also in a preview', () => {
    expect(renderToString(<Title preview={false} />)).toBe('<h1>Published</h1>');
    expect(renderToString(<Title preview />)).toBe('<h1>Published</h1>');
  });
});
