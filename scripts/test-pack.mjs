#!/usr/bin/env node
// Proves that the published shape of the packages works. It packs `genga`, `@genga-cms/react`
// and `@genga-cms/react-router`, installs the tarballs into a copy of examples/react-router
// outside the workspace, builds the copy, runs `genga-migrate`, starts the production server and
// checks a few pages. With DATABASE_URL, it also builds the admin route modules of genga 0.3 next
// to the new handler (scripts/fixtures/legacy-admin) and checks that both work on one database.
// Then it checks the tarball of `@genga-cms/node` in a plain Node server, and builds a copy of
// examples/next with the tarball of `@genga-cms/next`. It also builds a copy of
// examples/nuxt with the tarball of `@genga-cms/nuxt`, then serves the admin from it.
// It does the same for examples/astro and `@genga-cms/astro`.
// It does the same for examples/sveltekit and `@genga-cms/sveltekit`.
//
// Usage: DATABASE_URL=postgres://… node scripts/test-pack.mjs [--keep] [--react-router=7|8]
// Without DATABASE_URL, the script checks the build and the pages of a site with the CMS off.
// `--react-router=7` installs React Router 7 in the copy, at the range of the peer dependency of
// `genga`. The default is the React Router 8 of the example.
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const keep = process.argv.includes('--keep');
const reactRouterArg = process.argv.find((arg) => arg.startsWith('--react-router'));
const reactRouterMajor = reactRouterArg === undefined ? '8' : reactRouterArg.split('=')[1];
if (!['7', '8'].includes(reactRouterMajor)) throw new Error(`--react-router takes 7 or 8, not ${reactRouterMajor}.`);
const work = mkdtempSync(path.join(tmpdir(), 'genga-pack-'));
const app = path.join(work, 'app');
const port = Number(process.env.PORT ?? 3917);

function run(command, args, cwd) {
  console.log(`$ ${command} ${args.join(' ')}`);
  execFileSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env, CI: '1' } });
}

async function waitFor(url, timeoutMs = 30_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  throw new Error(`The server did not answer on ${url}.`);
}

async function expectStatus(url, expected, contains) {
  const response = await fetch(url, { redirect: 'manual' });
  const body = await response.text();
  if (response.status !== expected) throw new Error(`${url}: status ${response.status}, expected ${expected}.`);
  if (contains && !body.includes(contains)) throw new Error(`${url}: the body does not contain "${contains}".`);
  console.log(`ok ${response.status} ${url}`);
  return body;
}

/**
 * Walks the import graph of a built file. Fails on a bare import (a package or a Node built-in)
 * and on Node globals, so the entry runs on edge runtimes.
 */
function checkEdgeSafe(entry) {
  const seen = new Set();
  const problems = [];
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const code = readFileSync(file, 'utf8');
    for (const [, specifier] of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g)) {
      if (specifier.startsWith('.')) visit(path.resolve(path.dirname(file), specifier));
      else problems.push(`${path.basename(file)} imports ${specifier}`);
    }
    for (const name of ['Buffer', 'process.', 'require(']) {
      if (code.includes(name)) problems.push(`${path.basename(file)} uses ${name}`);
    }
  };
  visit(entry);
  if (problems.length) throw new Error(`genga/remote is not edge-safe:\n  ${problems.join('\n  ')}`);
  console.log(`ok genga/remote imports only its own ${seen.size} files`);
}

/** Fails when the tarball lacks the prebuilt admin app that `genga.handle` serves. */
function checkAdminApp(dir) {
  const manifest = JSON.parse(readFileSync(path.join(dir, 'dist/admin-app/genga-admin.json'), 'utf8'));
  for (const name of [manifest.script, manifest.style]) readFileSync(path.join(dir, 'dist/admin-app', name));
  console.log(`ok genga ships the admin app (${manifest.script}, ${manifest.style})`);
}

/** The range of the `react-router` peer dependency of `genga` for one major, for example `^7.18.4`. */
function peerRangeOf(major) {
  const genga = JSON.parse(readFileSync(path.join(root, 'packages/genga/package.json'), 'utf8'));
  const range = genga.peerDependencies['react-router']
    .split('||')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`^${major}.`));
  if (!range) throw new Error(`The react-router peer range of genga has no React Router ${major}.`);
  return range;
}

function pinReactRouter(pkg, major) {
  const range = peerRangeOf(major);
  for (const deps of [pkg.dependencies, pkg.devDependencies]) {
    for (const name of Object.keys(deps)) {
      if (name === 'react-router' || name.startsWith('@react-router/')) deps[name] = range;
    }
  }
  // @react-router/dev 7 has the peer typescript ^5.1.0 || ^6.0.0: npm refuses TypeScript 7.
  if (major === '7') pkg.devDependencies.typescript = '^6.0.3';
}

function checkInstalledMajor(name, major) {
  const { version } = JSON.parse(readFileSync(path.join(app, 'node_modules', name, 'package.json'), 'utf8'));
  if (version.split('.')[0] !== major) throw new Error(`${name} ${version} is installed, expected ${major}.x.`);
  console.log(`ok ${name} ${version}`);
}

/**
 * Stops the server and its children. On macOS, react-router-serve can outlive the SIGTERM sent to
 * `npm run start`, so the script signals the whole process group, then kills what is left.
 */
async function stopServer(child, timeoutMs = 5_000) {
  if (!child?.pid) return;
  const signalGroup = (signal) => {
    try {
      process.kill(-child.pid, signal);
    } catch (error) {
      // macOS answers EPERM, not ESRCH, for a group that holds only exited processes.
      if (error.code !== 'ESRCH' && error.code !== 'EPERM') throw error;
    }
  };
  if (child.exitCode === null && child.signalCode === null) {
    const exited = new Promise((resolve) => child.once('exit', resolve));
    signalGroup('SIGTERM');
    const timer = setTimeout(() => signalGroup('SIGKILL'), timeoutMs);
    await exited;
    clearTimeout(timer);
  }
  signalGroup('SIGKILL');
}

/** Copies an example out of the workspace, with its dependencies on the tarballs. */
function copyExample(name, target, dependencies, adjust = () => {}) {
  cpSync(path.join(root, 'examples', name), target, {
    recursive: true,
    filter: (source) =>
      !/[\\/](node_modules|build|\.react-router|\.next|\.nuxt|\.output|data|test-results|\.svelte-kit|dist|\.astro)([\\/]|$)/.test(
        source,
      ),
  });
  // Turbopack reads no file outside the project: the copy gets its own base config.
  cpSync(path.join(root, 'tsconfig.base.json'), path.join(target, 'tsconfig.base.json'));
  const tsconfigPath = path.join(target, 'tsconfig.json');
  writeFileSync(
    tsconfigPath,
    readFileSync(tsconfigPath, 'utf8').replace('../../tsconfig.base.json', './tsconfig.base.json'),
  );
  const pkgPath = path.join(target, 'package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  Object.assign(pkg.dependencies, dependencies);
  adjust(pkg);
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
}

/** Fails when the packed `@genga-cms/next` leaves a workspace range or loses its client boundary. */
function checkNextPackage(dir) {
  const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
  if (pkg.peerDependencies.genga !== `~${pkg.version}`) {
    throw new Error(`@genga-cms/next has the peer genga "${pkg.peerDependencies.genga}", not "~${pkg.version}".`);
  }
  if (!readFileSync(path.join(dir, 'dist/client.mjs'), 'utf8').startsWith('"use client"')) {
    throw new Error('dist/client.mjs of @genga-cms/next does not start with "use client".');
  }
  if (!/from "\.\/client\.mjs"/.test(readFileSync(path.join(dir, 'dist/index.mjs'), 'utf8'))) {
    throw new Error('dist/index.mjs of @genga-cms/next does not import the client components from ./client.mjs.');
  }
  console.log('ok @genga-cms/next keeps its client boundary and a lockstep peer range');
}

/** Packs a workspace package into the work directory and returns the file name of its tarball. */
function pack(name) {
  run('pnpm', ['--filter', name, 'pack', '--pack-destination', work], root);
  const prefix = name.replace('@', '').replace('/', '-');
  const tarball = readdirSync(work).find((file) => new RegExp(`^${prefix}-\\d+\\.\\d+\\.\\d+.*\\.tgz$`).test(file));
  if (!tarball) throw new Error(`pnpm pack wrote no tarball of ${name}.`);
  return tarball;
}

/** Fails when a packed adapter leaves a workspace range: its peer `genga` must be `~<version>`. */
function checkLockstepPeer(dir) {
  const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
  if (pkg.peerDependencies.genga !== `~${pkg.version}`) {
    throw new Error(`${pkg.name} has the peer genga "${pkg.peerDependencies.genga}", not "~${pkg.version}".`);
  }
  console.log(`ok ${pkg.name} has a lockstep peer range`);
}

function startServer(cwd, serverPort) {
  return spawn('npm', ['run', 'start'], {
    cwd,
    stdio: 'inherit',
    detached: true,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(serverPort),
      SITE_URL: `http://localhost:${serverPort}`,
    },
  });
}

async function call(url, init = {}) {
  const response = await fetch(url, { redirect: 'manual', ...init });
  const body = await response.text();
  return { status: response.status, headers: response.headers, body };
}

async function expectJson(url, init, expected) {
  const { status, body } = await call(url, init);
  if (status !== expected)
    throw new Error(`${init.method ?? 'GET'} ${url}: status ${status}, expected ${expected}: ${body}`);
  console.log(`ok ${status} ${init.method ?? 'GET'} ${url}`);
  return body ? JSON.parse(body) : null;
}

/**
 * The admin route modules of 0.3 and the handler of @genga-cms/react-router on one database, in
 * a real build: a sign-in with the old login action gives a cookie that the admin API accepts,
 * and `loadPage` answers a published post, a renamed slug and a missing post.
 */
async function checkLegacyAdmin(tarballs) {
  const legacy = path.join(work, 'legacy');
  copyExample('react-router', legacy, tarballs, (pkg) => {
    if (reactRouterMajor !== '8') pinReactRouter(pkg, reactRouterMajor);
  });
  rmSync(path.join(legacy, 'app/routes/page.tsx'));
  cpSync(path.join(root, 'scripts/fixtures/legacy-admin'), legacy, { recursive: true });
  run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], legacy);
  run('npm', ['run', 'typecheck'], legacy);
  run('npm', ['run', 'build'], legacy);

  const suffix = Date.now().toString(36);
  const email = `legacy-${suffix}@genga.test`;
  const password = randomBytes(24).toString('base64url');
  const sqlScript = (statement) =>
    execFileSync('node', ['--input-type=module', '-e', statement], { cwd: legacy, stdio: 'inherit' });
  const seed = [
    "import postgres from 'postgres';",
    "import { hashPassword } from 'genga/server';",
    'const sql = postgres(process.env.DATABASE_URL, { max: 1 });',
    `await sql\`INSERT INTO genga_users (email, name, role, password_hash) VALUES ('${email}', 'Legacy', 'admin', \${await hashPassword(${JSON.stringify(password)})})\`;`,
    'await sql.end();',
  ].join('\n');
  sqlScript(seed);

  const legacyPort = port + 1;
  const base = `http://localhost:${legacyPort}`;
  const child = startServer(legacy, legacyPort);
  let cleanUp = async () => {};
  try {
    await waitFor(base);
    const login = await expectStatus(`${base}/admin/login`, 200, 'name="password"');
    if (login.includes('genga-admin-path'))
      throw new Error('/admin/login is the admin app, not the route module of 0.3.');

    const form = new URLSearchParams({ email, password, next: '/admin' });
    const signIn = await call(`${base}/admin/login`, {
      method: 'POST',
      headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded' },
      body: form,
    });
    const cookie = signIn.headers.get('set-cookie')?.split(';')[0];
    if (signIn.status !== 302 || !cookie)
      throw new Error(`The login action answered ${signIn.status}, without a cookie.`);
    console.log('ok 302 POST /admin/login (route module of 0.3) with a cookie');

    const json = { cookie, origin: base, 'content-type': 'application/json' };
    await expectJson(`${base}/admin/api/views/layout`, { headers: { cookie } }, 200);
    const dashboard = await call(`${base}/admin`, { headers: { cookie } });
    if (dashboard.status !== 200) throw new Error(`The dashboard of 0.3 answered ${dashboard.status}.`);
    console.log('ok 200 /admin (route module of 0.3) with the cookie');

    const data = {
      title: 'Legacy post',
      slug: `legacy-old-${suffix}`,
      publishedDate: '2026-12-01',
      tags: [],
      body: [],
    };
    const created = await expectJson(
      `${base}/admin/api/documents`,
      {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ collection: 'posts', data }),
      },
      201,
    );
    const id = created.id ?? created.document?.id;
    cleanUp = () => call(`${base}/admin/api/documents/${id}`, { method: 'DELETE', headers: { cookie, origin: base } });
    const draftRev = (doc) => doc.draftRev ?? doc.document?.draftRev;
    let current = await expectJson(`${base}/admin/api/documents/${id}`, { headers: { cookie } }, 200);
    await expectJson(
      `${base}/admin/api/documents/${id}/publish`,
      {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ draftRev: draftRev(current) }),
      },
      200,
    );
    await expectStatus(`${base}/blog/legacy-old-${suffix}`, 200, 'Legacy post');
    current = await expectJson(`${base}/admin/api/documents/${id}`, { headers: { cookie } }, 200);
    const saved = await expectJson(
      `${base}/admin/api/documents/${id}/draft`,
      {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({ data: { ...data, slug: `legacy-new-${suffix}` }, draftRev: draftRev(current) }),
      },
      200,
    );
    await expectJson(
      `${base}/admin/api/documents/${id}/publish`,
      {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ draftRev: draftRev(saved) }),
      },
      200,
    );
    const moved = await call(`${base}/blog/legacy-old-${suffix}`);
    if (moved.status !== 301 || moved.headers.get('location') !== `/blog/legacy-new-${suffix}`) {
      throw new Error(
        `/blog/legacy-old-${suffix} answered ${moved.status} to ${moved.headers.get('location')}, not a 301.`,
      );
    }
    console.log('ok 301 from the old slug to the new slug (loadPage)');
    const page = await call(`${base}/blog/legacy-new-${suffix}`);
    if (page.status !== 200 || !page.headers.get('etag')) throw new Error('The renamed post has no ETag.');
    console.log('ok 200 the renamed post with an ETag (loadPage)');
    await expectStatus(`${base}/blog/legacy-missing`, 404);
    console.log(
      `\nThe route modules of 0.3 and @genga-cms/react-router work on one database with React Router ${reactRouterMajor}.`,
    );
  } finally {
    // The check leaves no post and no account that can sign in.
    await cleanUp().catch((error) => console.error('The post of the check was not deleted:', error));
    await stopServer(child);
    sqlScript(
      [
        "import postgres from 'postgres';",
        'const sql = postgres(process.env.DATABASE_URL, { max: 1 });',
        `await sql\`UPDATE genga_users SET disabled_at = now(), password_hash = NULL WHERE email = '${email}'\`;`,
        `await sql\`DELETE FROM genga_sessions WHERE user_id IN (SELECT id FROM genga_users WHERE email = '${email}')\`;`,
        'await sql.end();',
      ].join('\n'),
    );
  }
}

/** Runs the packed `@genga-cms/node` in a plain Node server, outside the workspace. */
function checkNodePackage(gengaTarball, nodeTarball) {
  const dir = path.join(work, 'node');
  mkdirSync(dir);
  writeFileSync(
    path.join(dir, 'package.json'),
    `${JSON.stringify({ name: 'genga-node-check', private: true, type: 'module', dependencies: { genga: `file:../${gengaTarball}`, '@genga-cms/node': `file:../${nodeTarball}` } }, null, 2)}\n`,
  );
  run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], dir);
  checkLockstepPeer(path.join(dir, 'node_modules/@genga-cms/node'));
  const script = [
    "import http from 'node:http';",
    "import { toNodeListener } from '@genga-cms/node';",
    'const listener = toNodeListener({',
    "  handle: async (request) => (new URL(request.url).pathname === '/admin' ? new Response(await request.text()) : null),",
    "}, { fallback: (_req, res) => res.end('site') });",
    'const server = http.createServer(listener);',
    "await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));",
    'const base = `http://127.0.0.1:${server.address().port}`;',
    "const admin = await (await fetch(`${base}/admin`, { method: 'POST', body: 'body' })).text();",
    'const site = await (await fetch(`${base}/blog`)).text();',
    'server.close();',
    "if (admin !== 'body' || site !== 'site') throw new Error(`admin: ${admin}, site: ${site}`);",
  ].join('\n');
  execFileSync('node', ['--input-type=module', '-e', script], { cwd: dir, stdio: 'inherit' });
  console.log('ok the packed @genga-cms/node serves a Genga path and a site path');
}

let server;
try {
  const tarball = pack('genga');
  const reactTarball = pack('@genga-cms/react');
  const reactRouterTarball = pack('@genga-cms/react-router');
  const tarballs = {
    genga: `file:../${tarball}`,
    '@genga-cms/react': `file:../${reactTarball}`,
    '@genga-cms/react-router': `file:../${reactRouterTarball}`,
  };

  copyExample('react-router', app, tarballs, (pkg) => {
    if (reactRouterMajor !== '8') pinReactRouter(pkg, reactRouterMajor);
  });

  run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], app);
  for (const name of ['react-router', '@react-router/dev', '@react-router/serve']) {
    checkInstalledMajor(name, reactRouterMajor);
  }
  checkLockstepPeer(path.join(app, 'node_modules/@genga-cms/react'));
  checkLockstepPeer(path.join(app, 'node_modules/@genga-cms/react-router'));
  checkEdgeSafe(path.join(app, 'node_modules/genga/dist/remote.mjs'));
  checkAdminApp(path.join(app, 'node_modules/genga'));
  run('npm', ['run', 'typecheck'], app);
  run('npm', ['run', 'build'], app);

  const serverBuild = readFileSync(path.join(app, 'build/server/index.js'), 'utf8');
  if (!/from ["']genga\/server["']/.test(serverBuild)) {
    throw new Error('The server build does not import genga/server from node_modules.');
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) run(path.join(app, 'node_modules/.bin/genga-migrate'), [], app);

  server = startServer(app, port);
  const base = `http://localhost:${port}`;
  await waitFor(base);

  const home = await expectStatus(`${base}/`, 200, 'Genga example');
  if (databaseUrl) {
    const login = await expectStatus(`${base}/admin/login`, 200, '<meta name="genga-admin-path" content="/admin">');
    const css = /href="(\/admin\/_app\/admin-[^"]+\.css)"/.exec(login)?.[1];
    const script = /src="(\/admin\/_app\/main-[^"]+\.js)"/.exec(login)?.[1];
    if (!css || !script) throw new Error('The admin shell links no stylesheet or no script under /admin/_app/.');
    await expectStatus(`${base}${css}`, 200, 'data-genga-admin');
    await expectStatus(`${base}${script}`, 200);
    await expectStatus(`${base}/admin`, 200, 'id="genga-admin"');
    await expectStatus(`${base}/admin/_app/missing.js`, 404);
    await expectStatus(`${base}/admin/api/views/layout`, 401);
    await expectStatus(`${base}/blog/missing`, 404);
  } else {
    if (!home.includes('The CMS is off')) throw new Error('The home page does not say that the CMS is off.');
    await expectStatus(`${base}/admin/login`, 503);
  }
  console.log(`\nThe packed tarball installs, builds and serves with React Router ${reactRouterMajor}.`);
  await stopServer(server);
  server = undefined;

  if (databaseUrl) await checkLegacyAdmin(tarballs);
  checkNodePackage(tarball, pack('@genga-cms/node'));

  const nextTarball = pack('@genga-cms/next');
  const nextApp = path.join(work, 'next');
  copyExample('next', nextApp, { genga: `file:../${tarball}`, '@genga-cms/next': `file:../${nextTarball}` });
  run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], nextApp);
  checkNextPackage(path.join(nextApp, 'node_modules/@genga-cms/next'));
  if (existsSync(path.join(nextApp, 'node_modules/react-router'))) {
    throw new Error('npm installed react-router in the Next.js example: genga must not need it.');
  }
  console.log('ok the Next.js example installs genga without react-router');
  run('npm', ['run', 'typecheck'], nextApp);
  // The build reads no content: the pages render at their first request.
  const build = execFileSync('npm', ['run', 'build'], {
    cwd: nextApp,
    encoding: 'utf8',
    env: { ...process.env, CI: '1', GENGA_URL: 'http://localhost:1' },
  });
  console.log(build);
  if (!/● \/blog\/\[slug\]/.test(build))
    throw new Error('The Next.js example does not build /blog/[slug] as a static route.');
  console.log('\nThe packed @genga-cms/next installs and builds the Next.js example.');

  const nuxtTarball = pack('@genga-cms/nuxt');
  const nuxtApp = path.join(work, 'nuxt');
  copyExample('nuxt', nuxtApp, { genga: `file:../${tarball}`, '@genga-cms/nuxt': `file:../${nuxtTarball}` });
  run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], nuxtApp);
  checkLockstepPeer(path.join(nuxtApp, 'node_modules/@genga-cms/nuxt'));
  run('npm', ['run', 'build'], nuxtApp);
  run('npm', ['run', 'typecheck'], nuxtApp);
  if (databaseUrl) {
    // Embedded mode: the Nuxt server serves the admin app of the tarball.
    server = spawn('npm', ['run', 'start'], {
      cwd: nuxtApp,
      stdio: 'inherit',
      detached: true,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: String(port),
        GENGA_URL: '',
        GENGA_SITE_URL: `http://127.0.0.1:${port}`,
        GENGA_MEDIA_DIR: path.join(work, 'nuxt-media'),
      },
    });
    const nuxtBase = `http://127.0.0.1:${port}`;
    await waitFor(nuxtBase);
    await expectStatus(`${nuxtBase}/`, 200, 'Genga example');
    const login = await expectStatus(`${nuxtBase}/admin/login`, 200, 'id="genga-admin"');
    const css = /href="(\/admin\/_app\/admin-[^"]+\.css)"/.exec(login)?.[1];
    if (!css) throw new Error('The admin shell of the Nuxt example links no stylesheet under /admin/_app/.');
    await expectStatus(`${nuxtBase}${css}`, 200);
    await expectStatus(`${nuxtBase}/admin/api/views/layout`, 401);
    await expectStatus(`${nuxtBase}/media/missing.png`, 404);
    // A write reaches the origin check of Genga through the module handler.
    const write = await fetch(`${nuxtBase}/admin/api/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: '{}',
    });
    if (write.status !== 403) throw new Error(`POST /admin/api/session: status ${write.status}, expected 403.`);
    console.log('ok 403 POST /admin/api/session from another origin');
    await stopServer(server);
    server = undefined;
  }
  console.log('\nThe packed @genga-cms/nuxt installs and builds the Nuxt example.');

  const svelteTarball = pack('@genga-cms/sveltekit');
  const svelteApp = path.join(work, 'sveltekit');
  copyExample('sveltekit', svelteApp, {
    genga: `file:../${tarball}`,
    '@genga-cms/sveltekit': `file:../${svelteTarball}`,
  });
  run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], svelteApp);
  checkLockstepPeer(path.join(svelteApp, 'node_modules/@genga-cms/sveltekit'));
  run('npm', ['run', 'typecheck'], svelteApp);
  run('npm', ['run', 'build'], svelteApp);
  if (databaseUrl) {
    // Embedded mode: the SvelteKit server serves the admin app of the tarball.
    const svelteBase = `http://127.0.0.1:${port}`;
    server = spawn('npm', ['run', 'start'], {
      cwd: svelteApp,
      stdio: 'inherit',
      detached: true,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: String(port),
        ORIGIN: svelteBase,
        GENGA_URL: '',
        GENGA_SITE_URL: svelteBase,
        GENGA_MEDIA_DIR: path.join(work, 'sveltekit-media'),
      },
    });
    await waitFor(svelteBase);
    await expectStatus(`${svelteBase}/`, 200, 'Genga example');
    const login = await expectStatus(`${svelteBase}/admin/login`, 200, 'id="genga-admin"');
    const css = /href="(\/admin\/_app\/admin-[^"]+\.css)"/.exec(login)?.[1];
    if (!css) throw new Error('The admin shell of the SvelteKit example links no stylesheet under /admin/_app/.');
    await expectStatus(`${svelteBase}${css}`, 200);
    await expectStatus(`${svelteBase}/admin/api/views/layout`, 401);
    await expectStatus(`${svelteBase}/media/missing.png`, 404);
    // A write reaches the origin check of Genga through the hook.
    const write = await fetch(`${svelteBase}/admin/api/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: '{}',
    });
    if (write.status !== 403) throw new Error(`POST /admin/api/session: status ${write.status}, expected 403.`);
    console.log('ok 403 POST /admin/api/session from another origin');
    await stopServer(server);
    server = undefined;
  }
  console.log('\nThe packed @genga-cms/sveltekit installs and builds the SvelteKit example.');

  const astroTarball = pack('@genga-cms/astro');
  const astroApp = path.join(work, 'astro');
  copyExample('astro', astroApp, { genga: `file:../${tarball}`, '@genga-cms/astro': `file:../${astroTarball}` });
  run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], astroApp);
  checkLockstepPeer(path.join(astroApp, 'node_modules/@genga-cms/astro'));
  run('npm', ['run', 'typecheck'], astroApp);
  run('npm', ['run', 'build'], astroApp);
  if (databaseUrl) {
    // Embedded mode: the Astro server serves the admin app of the tarball.
    server = spawn('npm', ['run', 'start'], {
      cwd: astroApp,
      stdio: 'inherit',
      detached: true,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: String(port),
        GENGA_URL: '',
        GENGA_SITE_URL: `http://127.0.0.1:${port}`,
        GENGA_MEDIA_DIR: path.join(work, 'astro-media'),
      },
    });
    const astroBase = `http://127.0.0.1:${port}`;
    await waitFor(astroBase);
    await expectStatus(`${astroBase}/`, 200, 'Genga example');
    const login = await expectStatus(`${astroBase}/admin/login`, 200, 'id="genga-admin"');
    const css = /href="(\/admin\/_app\/admin-[^"]+\.css)"/.exec(login)?.[1];
    if (!css) throw new Error('The admin shell of the Astro example links no stylesheet under /admin/_app/.');
    await expectStatus(`${astroBase}${css}`, 200);
    await expectStatus(`${astroBase}/admin/api/views/layout`, 401);
    // `ALL` routes every method: a write reaches the origin check of Genga, not a 404 or a 405 of Astro.
    const write = await fetch(`${astroBase}/admin/api/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: '{}',
    });
    if (write.status !== 403) throw new Error(`POST /admin/api/session: status ${write.status}, expected 403.`);
    console.log('ok 403 POST /admin/api/session from another origin');
    await expectStatus(`${astroBase}/media/missing.png`, 404);
  }
  console.log('\nThe packed @genga-cms/astro installs and builds the Astro example.');
} finally {
  await stopServer(server);
  if (keep) console.log(`Kept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}
