// Checks the internal links of the built site: each target page must exist, and each
// fragment must be the id of an element on that page. Run it after `astro build`.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const base = (process.env.DOCS_BASE ?? '/').replace(/\/?$/, '/');

const pages = new Map();
for (const file of walk(dist)) {
  if (!file.endsWith('.html')) continue;
  const html = readFileSync(file, 'utf8');
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => decode(match[1])));
  pages.set(routeOf(file), { file, html, ids });
}

const errors = [];
for (const [route, page] of pages) {
  for (const match of page.html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const link = decode(match[1]);
    if (/^([a-z]+:|\/\/)/i.test(link)) continue;
    const url = new URL(link, `https://site.invalid${route}`);
    if (!url.pathname.startsWith(base)) {
      errors.push(`${route}: ${link} is outside the base ${base}`);
      continue;
    }
    if (/\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.endsWith('.html')) {
      if (!exists(join(dist, url.pathname.slice(base.length)))) errors.push(`${route}: ${link} does not exist`);
      continue;
    }
    const target = pages.get(url.pathname.replace(/index\.html$/, ''));
    if (!target) errors.push(`${route}: ${link} is not a page`);
    else if (url.hash && !target.ids.has(decodeURIComponent(url.hash.slice(1))))
      errors.push(`${route}: ${link} has no element with the id "${url.hash.slice(1)}"`);
  }
}

if (errors.length > 0) {
  console.error([...new Set(errors)].join('\n'));
  console.error(`\n${new Set(errors).size} broken links.`);
  process.exit(1);
}
console.log(`Checked the links of ${pages.size} pages.`);

function* walk(directory) {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}

function routeOf(file) {
  const path = relative(dist, file).split('\\').join('/');
  return base + path.replace(/(^|\/)index\.html$/, '$1');
}

function exists(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function decode(value) {
  return value.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#39;', "'");
}
