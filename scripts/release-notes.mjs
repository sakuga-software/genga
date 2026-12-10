#!/usr/bin/env node
// Prints the notes of the GitHub release of one version, from the CHANGELOG.md files that
// Changesets writes in each package. All packages share one version, but each changelog holds
// only the changesets of its package. The notes join the `## <version>` section of each package,
// `genga` first, under a heading with the package name.
//
// The notes leave out the "Updated dependencies" entries and the sections with no other entry.
// The script fails if `packages/genga/CHANGELOG.md` has no section for the version, or if no
// package has a change.
//
// Usage: node scripts/release-notes.mjs <version> [output file]
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [version, output] = process.argv.slice(2);
if (!version) {
  console.error('Usage: node scripts/release-notes.mjs <version> [output file]');
  process.exit(2);
}

function readSection(changelogPath) {
  if (!existsSync(changelogPath)) return null;
  const lines = readFileSync(changelogPath, 'utf8').split('\n');
  const start = lines.findIndex((line) => line.trimEnd() === `## ${version}`);
  if (start === -1) return null;
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  return lines.slice(start + 1, end === -1 ? undefined : end);
}

/** Removes the "Updated dependencies" entries with their nested lines, and the headings left empty. */
function keepChanges(lines) {
  const kept = [];
  let insideDependencies = false;
  for (const line of lines) {
    if (line.startsWith('- Updated dependencies')) {
      insideDependencies = true;
      continue;
    }
    if (insideDependencies && (line.startsWith('  ') || line.trim() === '')) continue;
    insideDependencies = false;
    if (line.trim() === 'No changes in this release.') continue;
    kept.push(line);
  }
  const withoutEmptyHeadings = kept.filter((line, index) => {
    if (!line.startsWith('### ')) return true;
    const next = kept.slice(index + 1).find((candidate) => candidate.trim() !== '');
    return next !== undefined && !next.startsWith('#');
  });
  return withoutEmptyHeadings.join('\n').trim();
}

function packageName(dir) {
  return JSON.parse(readFileSync(path.join(root, dir, 'package.json'), 'utf8')).name;
}

const others = readdirSync(path.join(root, 'packages'))
  .filter((name) => name !== 'genga' && existsSync(path.join(root, 'packages', name, 'package.json')))
  .map((name) => `packages/${name}`)
  .toSorted();
const dirs = ['packages/genga', ...others, 'apps/server'];

const parts = [];
for (const dir of dirs) {
  const section = readSection(path.join(root, dir, 'CHANGELOG.md'));
  if (section === null) {
    if (dir === 'packages/genga') {
      console.error(
        `packages/genga/CHANGELOG.md has no section "## ${version}". Merge the pull request "chore: version packages" of Changesets to release.`,
      );
      process.exit(1);
    }
    continue;
  }
  const changes = keepChanges(section);
  if (changes !== '') parts.push(`## ${packageName(dir)}\n\n${changes}`);
}

if (parts.length === 0) {
  console.error(
    `The CHANGELOG.md files have no change for ${version}: only "Updated dependencies" or "No changes in this release.". Add a changeset before you release.`,
  );
  process.exit(1);
}

const notes = `${parts.join('\n\n')}\n`;
if (output) writeFileSync(output, notes);
else process.stdout.write(notes);
