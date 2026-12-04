import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import starlightOpenAPI, { openAPISidebarGroups } from 'starlight-openapi';

// The hosting is not chosen yet. DOCS_SITE and DOCS_BASE set the public URL at build time.
export default defineConfig({
  site: process.env.DOCS_SITE ?? 'https://genga.sakuga.dev',
  base: process.env.DOCS_BASE ?? '/',
  publicDir: '../../docs/assets',
  integrations: [
    starlight({
      title: 'Genga',
      plugins: [
        starlightOpenAPI([
          {
            base: 'reference/api',
            schema: '../../docs/openapi.yaml',
            sidebar: { label: 'API reference', collapsed: true },
          },
        ]),
      ],
      description: 'A React CMS that lives inside your app, and edits your real components live.',
      logo: { light: '../../docs/assets/logo-light.svg', dark: '../../docs/assets/logo-dark.svg', replacesTitle: true },
      favicon: '/logo-light.svg',
      components: { MarkdownContent: './src/components/MarkdownContent.astro' },
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/sakuga-software/genga' }],
      sidebar: [
        {
          label: 'Start here',
          items: [{ label: 'Overview', link: '/' }, 'getting-started', 'live-preview', 'guides/migrate-to-admin-app'],
        },
        {
          label: 'Guides',
          items: [
            'configuration',
            { label: 'Collections and fields', link: '/configuration/#collection-options' },
            { label: 'The admin', link: '/configuration/#the-admin-app' },
            { label: 'S3 storage', link: '/configuration/#s3-storage' },
            'blocks',
            'preview-bridge',
            'content-source',
            'events',
            'mcp',
            'headless-server',
          ],
        },
        { label: 'Adapters', items: [{ autogenerate: { directory: 'adapters' } }] },
        { label: 'Reference', items: ['api', ...openAPISidebarGroups, 'security', 'architecture'] },
        { label: 'Design notes', collapsed: true, items: [{ autogenerate: { directory: 'design' } }] },
        { label: 'Project', items: ['project/contributing', 'project/security-policy', 'project/changelog'] },
      ],
    }),
  ],
});
