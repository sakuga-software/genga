import node from '@astrojs/node';
import { defineConfig, memoryCache } from 'astro/config';

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  // The route cache keeps each page until a publish webhook purges its Genga cache tags.
  cache: { provider: memoryCache() },
  server: { port: 3200 },
  // Embedded mode: Genga loads its admin app, `postgres` and `sharp` from node_modules at run time.
  vite: { ssr: { external: ['genga'] } },
});
