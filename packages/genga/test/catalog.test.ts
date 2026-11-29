import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { IntlMessageFormat } from 'intl-messageformat';
import { createCatalog, formatMessage, type LocaleTree } from '../src/i18n/catalog';

const LOCALES = path.resolve(import.meta.dirname, '../src/i18n/locales');

function leaves(tree: LocaleTree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]): [string, string][] =>
    typeof value === 'string' ? [[`${prefix}${key}`, value]] : leaves(value, `${prefix}${key}.`),
  );
}

describe('locale catalogs', () => {
  const source = {
    title: 'Media',
    count: '{count, plural, one {# file} other {# files}}',
    nested: { hi: 'Hello {name}' },
  };
  const french = {
    title: 'Médias',
    count: '{count, plural, one {# fichier} many {# fichiers} other {# fichiers}}',
    nested: { hi: '' },
  };
  const catalog = createCatalog(source, { fr: french });

  it('formats ICU plurals and numbers in the language', () => {
    expect(catalog('en')('count', { count: 1 })).toBe('1 file');
    expect(catalog('en')('count', { count: 1234 })).toBe('1,234 files');
    expect(catalog('fr')('count', { count: 1234 })).toBe('1 234 fichiers');
    expect(formatMessage('{n, number}', 'fr', { n: 1.5 })).toBe('1,5');
    expect(formatMessage('{size, number, ::.0} MB', 'en', { size: 2 })).toBe('2.0 MB');
    expect(formatMessage('{size, number, ::.0} Mo', 'fr', { size: 1.25 })).toBe('1,3 Mo');
  });

  it('falls back to English for a key that a target does not hold, or holds empty', () => {
    expect(catalog('fr')('title')).toBe('Médias');
    expect(catalog('fr')('nested.hi', { name: 'Ada' })).toBe('Hello Ada');
    const broken = createCatalog(source, { fr: { ...french, title: 'Médias {' } });
    expect(broken('fr')('title')).toBe('Media');
    const sparse = createCatalog(source, { fr: {} });
    expect(sparse('fr')('nested.hi', { name: 'Ada' })).toBe('Hello Ada');
  });

  it('gives the text of a message that does not parse, never an exception', () => {
    expect(formatMessage('Broken {', 'en')).toBe('Broken {');
  });

  it('holds in each target only keys of the English source, and every text parses as ICU', () => {
    const read = (language: string, file: string) =>
      JSON.parse(readFileSync(path.join(LOCALES, language, file), 'utf8')) as LocaleTree;
    for (const file of readdirSync(path.join(LOCALES, 'en'))) {
      const en = leaves(read('en', file));
      const enKeys = new Set(en.map(([key]) => key));
      for (const [key, value] of en)
        expect(() => new IntlMessageFormat(value, 'en'), `en/${file} ${key}`).not.toThrow();
      for (const [key, value] of leaves(read('fr', file))) {
        expect(enKeys.has(key), `fr/${file} ${key}`).toBe(true);
        expect(() => new IntlMessageFormat(value, 'fr'), `fr/${file} ${key}`).not.toThrow();
      }
    }
  });

  it('names only keys of server.json in the code of the server', () => {
    const server = leaves(JSON.parse(readFileSync(path.join(LOCALES, 'en/server.json'), 'utf8')) as LocaleTree);
    const known = new Set(server.map(([key]) => key));
    const src = path.resolve(import.meta.dirname, '../src');
    const used = new Set<string>();
    for (const dir of ['server', 'fields', 'i18n']) {
      for (const file of readdirSync(path.join(src, dir), { recursive: true }) as string[]) {
        if (!file.endsWith('.ts')) continue;
        const code = readFileSync(path.join(src, dir, file), 'utf8');
        for (const [, key] of code.matchAll(/\b(?:text|localText|issue|issueMessage|issueText)\('([A-Za-z]+)'/g))
          used.add(key);
        for (const [, union] of code.matchAll(/type ConsentReason = ([^;]+);/g)) {
          for (const [, key] of union.matchAll(/'([A-Za-z]+)'/g)) used.add(key);
        }
      }
    }
    expect(used.size).toBeGreaterThan(40);
    expect([...used].filter((key) => !known.has(key))).toEqual([]);
  });
});
