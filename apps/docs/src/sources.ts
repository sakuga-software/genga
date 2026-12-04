/**
 * The pages of the site. Each page reads a Markdown file of the repository, so the files stay
 * the single source of the text. Paths are relative to the root of the repository.
 */
export interface PageSource {
  /** The route of the page, for example `configuration`. `index` is the home page. */
  id: string;
  file: string;
  /** If not set, the first `# ` heading of the file is the title, and the page drops that heading. */
  title?: string;
  /** If set, the page holds only these `## ` sections of the file, in this order. */
  sections?: string[];
}

export const pages: PageSource[] = [
  { id: 'index', file: 'README.md', title: 'Genga', sections: ['Why Genga', 'Features', 'Comparison'] },
  {
    id: 'getting-started',
    file: 'README.md',
    title: 'Getting started',
    sections: ['Quick start: inside a React Router app', 'Quick start: headless with Docker'],
  },
  { id: 'live-preview', file: 'README.md', title: 'How live preview works', sections: ['How live preview works'] },
  { id: 'configuration', file: 'docs/configuration.md' },
  { id: 'blocks', file: 'docs/blocks.md' },
  { id: 'preview-bridge', file: 'docs/preview-bridge.md' },
  { id: 'content-source', file: 'docs/content-source.md' },
  { id: 'events', file: 'docs/events.md' },
  { id: 'mcp', file: 'docs/mcp.md' },
  { id: 'headless-server', file: 'docs/headless-server.md' },
  { id: 'api', file: 'docs/api.md' },
  { id: 'security', file: 'docs/security.md' },
  { id: 'architecture', file: 'docs/architecture.md' },
  { id: 'guides/migrate-to-admin-app', file: 'docs/migrate-to-admin-app.md' },
  { id: 'design/adapters', file: 'docs/adapters.md' },
  { id: 'design/on-site-editing', file: 'docs/on-site-editing.md' },
  { id: 'design/mcp-oauth', file: 'docs/mcp-oauth.md' },
  { id: 'project/contributing', file: 'CONTRIBUTING.md' },
  { id: 'project/security-policy', file: 'SECURITY.md' },
  { id: 'project/changelog', file: 'CHANGELOG.md' },
];

/** Each adapter package gets a page from its README, at `adapters/<directory name>`. */
export const adapterReadmes = { directory: 'packages', exclude: ['genga'] };

export const repositoryUrl = 'https://github.com/sakuga-software/genga';
