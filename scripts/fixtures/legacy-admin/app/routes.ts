import { type RouteConfig, index, layout, route } from '@react-router/dev/routes';

// The admin route modules of genga 0.3 next to the handler of @genga-cms/react-router, on one
// database. `pnpm test:pack` builds this app over a copy of examples/react-router.
export default [
  route('/admin/api/*', 'routes/genga.ts', { id: 'genga-admin-api' }),
  route('/media/*', 'routes/genga.ts', { id: 'genga-media' }),
  route('/admin', 'routes/admin/shell.tsx', [
    route('login', 'routes/admin/login.tsx'),
    layout('routes/admin/app.tsx', [index('routes/admin/dashboard.tsx')]),
  ]),
  layout('routes/site-layout.tsx', [index('routes/home.tsx'), route('/blog/:slug', 'routes/post.tsx')]),
] satisfies RouteConfig;
