import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Loader } from 'astro/loaders';
import { adapterReadmes, pages, repositoryUrl, type PageSource } from './sources';

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url));
const assetsDirectory = 'docs/assets/';

/** Loads the pages of `sources.ts` from the Markdown files of the repository. */
export function repositoryLoader(): Loader {
  return {
    name: 'genga-repository-loader',
    async load({ store, parseData, renderMarkdown, generateDigest, config, watcher, logger }) {
      const sources = [...pages, ...adapterPages()];
      const routes = new Map(sources.filter((page) => !page.sections).map((page) => [page.file, page.id]));
      const base = config.base.endsWith('/') ? config.base : `${config.base}/`;

      const loadAll = async () => {
        store.clear();
        for (const page of sources) {
          const markdown = readFileSync(join(repositoryRoot, page.file), 'utf8');
          const { title, body } = extractPage(page, markdown);
          const rewritten = mermaidToHtml(rewriteLinks(body, page.file, routes, base));
          const data = await parseData({ id: page.id, data: { title } });
          store.set({
            id: page.id,
            data,
            body: rewritten,
            filePath: relative(process.cwd(), join(repositoryRoot, page.file)),
            digest: generateDigest(rewritten),
            rendered: await renderMarkdown(rewritten, { fileURL: pathToFileURL(join(repositoryRoot, page.file)) }),
          });
        }
      };

      await loadAll();

      if (watcher) {
        const files = new Set(sources.map((page) => join(repositoryRoot, page.file)));
        watcher.add([...files]);
        watcher.on('change', async (changed) => {
          if (!files.has(changed)) return;
          logger.info(`Reload ${relative(repositoryRoot, changed)}`);
          await loadAll();
        });
      }
    },
  };
}

function adapterPages(): PageSource[] {
  const directory = join(repositoryRoot, adapterReadmes.directory);
  return readdirSync(directory)
    .filter((name) => !adapterReadmes.exclude.includes(name))
    .filter((name) => existsSync(join(directory, name, 'README.md')))
    .sort()
    .map((name) => ({ id: `adapters/${name}`, file: `${adapterReadmes.directory}/${name}/README.md` }));
}

function extractPage(page: PageSource, markdown: string): { title: string; body: string } {
  const blocks = splitSections(markdown);
  if (page.sections) {
    const body = page.sections.map((heading) => {
      const section = blocks.find((block) => block.heading === heading);
      if (!section) throw new Error(`${page.file} has no section "## ${heading}" for the page "${page.id}".`);
      return section.text;
    });
    return { title: page.title ?? page.sections[0], body: body.join('\n') };
  }
  const lines = markdown.split('\n');
  const titleLine = lines.findIndex((line) => line.startsWith('# '));
  if (titleLine === -1 && !page.title) throw new Error(`${page.file} has no "# " heading to use as a title.`);
  const title = page.title ?? lines[titleLine].slice(2).trim();
  const body = titleLine === -1 ? markdown : lines.slice(titleLine + 1).join('\n');
  return { title, body };
}

/** Splits a Markdown file at each `## ` heading outside a code fence. */
function splitSections(markdown: string): { heading: string; text: string }[] {
  const sections: { heading: string; text: string }[] = [];
  let current: { heading: string; lines: string[] } | undefined;
  let fence: string | undefined;
  const close = () => current && sections.push({ heading: current.heading, text: current.lines.join('\n') });
  for (const line of markdown.split('\n')) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker && (!fence || marker.startsWith(fence))) fence = fence ? undefined : marker;
    if (!fence && line.startsWith('## ')) {
      close();
      current = { heading: line.slice(3).trim(), lines: [line] };
    } else {
      current?.lines.push(line);
    }
  }
  close();
  return sections;
}

/**
 * Changes each relative link of the file:
 * - a link to a file with a page goes to that page,
 * - a link to `docs/assets/` goes to the copy of the asset on the site,
 * - a link to another file of the repository goes to that file on GitHub.
 */
function rewriteLinks(markdown: string, file: string, routes: Map<string, string>, base: string): string {
  const resolve = (target: string) => {
    if (/^([a-z]+:|#|\/)/i.test(target)) return target;
    const [path, hash = ''] = target.split('#');
    const resolved = posix.normalize(posix.join(posix.dirname(file), path));
    const fragment = hash ? `#${hash}` : '';
    const route = routes.get(resolved);
    if (route) return `${base}${route === 'index' ? '' : `${route}/`}${fragment}`;
    if (resolved.startsWith(assetsDirectory)) return `${base}${resolved.slice(assetsDirectory.length)}`;
    const absolute = join(repositoryRoot, resolved);
    if (!existsSync(absolute)) throw new Error(`${file} links to ${target}, and ${resolved} does not exist.`);
    const kind = statSync(absolute).isDirectory() ? 'tree' : 'blob';
    return `${repositoryUrl}/${kind}/main/${resolved}${fragment}`;
  };
  return mapLinesOutsideFences(markdown, (line) =>
    line
      .replace(/\]\(([^)\s]+)\)/g, (_, target: string) => `](${resolve(target)})`)
      .replace(/\b(src|href|srcset)="([^"]+)"/g, (_, name: string, target: string) => `${name}="${resolve(target)}"`),
  );
}

/** The page script of `MarkdownContent.astro` draws each `pre.mermaid` element as a diagram. */
function mermaidToHtml(markdown: string): string {
  return markdown.replace(/^```mermaid\n([\s\S]*?)^```$/gm, (_, diagram: string) => {
    const escaped = diagram.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return `<pre class="mermaid">${escaped}</pre>`;
  });
}

function mapLinesOutsideFences(markdown: string, map: (line: string) => string): string {
  let fence: string | undefined;
  return markdown
    .split('\n')
    .map((line) => {
      const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
      if (marker && (!fence || marker.startsWith(fence))) {
        fence = fence ? undefined : marker;
        return line;
      }
      return fence ? line : map(line);
    })
    .join('\n');
}
