import { expect, test, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';

const GENGA = process.env.E2E_GENGA_URL ?? 'http://localhost:3930';
const SITE = process.env.E2E_SITE_URL ?? 'http://127.0.0.1:3931';
const SETUP_URL = process.env.E2E_SETUP_URL ?? '';
const PASSWORD = 'a-long-e2e-password';
const FRAME = 'iframe[title="Aperçu de la page sur le site"]';

/** A PNG of 1 × 1 pixel. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const RUN = Date.now().toString(36);
const SLUG = `hello-${RUN}`;
const RENAMED = `renamed-${RUN}`;

const heroId = crypto.randomUUID();
const textId = crypto.randomUUID();

function body(heroTitle: string) {
  return [
    { _id: heroId, _type: 'hero', title: heroTitle, text: '', image: null, ctaLabel: '', ctaUrl: '' },
    {
      _id: textId,
      _type: 'rich-text',
      content: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Server text', marks: [{ type: 'bold' }] }] }],
      },
    },
  ];
}

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let admin: Page;
let api: APIRequestContext;
let postId = '';
let mediaId = '';

/** A call to the admin API with the session of the admin. Writes need the Origin of the admin. */
async function call(method: string, pathname: string, data?: unknown) {
  const response = await api.fetch(`${GENGA}/admin/api${pathname}`, {
    method,
    headers: { Origin: GENGA },
    ...(data === undefined ? {} : { data }),
  });
  expect(response.ok(), `${method} ${pathname}: ${response.status()} ${await response.text()}`).toBe(true);
  return response.json();
}

async function draftRev(id: string): Promise<number> {
  return (await call('GET', `/documents/${id}`)).document.draftRev;
}

async function saveAndPublish(id: string, data: Record<string, unknown>) {
  const saved = await call('PUT', `/documents/${id}/draft`, { data, draftRev: await draftRev(id) });
  await call('POST', `/documents/${id}/publish`, { draftRev: saved.draftRev });
}

/** The HTML of a site page for a visitor without cookies. */
async function visit(request: APIRequestContext, pathname: string) {
  const response = await request.get(`${SITE}${pathname}`, { maxRedirects: 0 });
  return { status: response.status(), headers: response.headers(), html: await response.text() };
}

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext();
  admin = await context.newPage();
  api = context.request;
});

test.afterAll(async () => {
  await context?.close();
});

test('the setup link creates the first admin', async () => {
  expect(SETUP_URL, 'e2e/run.mjs gives the setup link').not.toBe('');
  await admin.goto(SETUP_URL);
  await admin.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
  await admin.getByLabel('Confirmer le mot de passe').fill(PASSWORD);
  await admin.getByRole('button', { name: /Créer le compte|Enregistrer/ }).click();
  await expect(admin).toHaveURL(new RegExp(`^${GENGA}/admin/?$`));
});

test('a published post renders on the server, and its read stays in the tag cache', async ({ request }) => {
  const upload = await api.post(`${GENGA}/admin/api/media`, {
    headers: { Origin: GENGA },
    multipart: { file: { name: 'pixel.png', mimeType: 'image/png', buffer: PNG }, alt: 'A pixel' },
  });
  expect(upload.ok(), await upload.text()).toBe(true);
  mediaId = (await upload.json()).media.id;

  const created = await call('POST', '/documents', {
    collection: 'posts',
    data: { title: 'Hello Nuxt', slug: SLUG, publishedDate: '2026-12-04', body: body('Hero one') },
  });
  postId = created.id;
  await saveAndPublish(postId, {
    title: 'Hello Nuxt',
    slug: SLUG,
    publishedDate: '2026-12-04',
    cover: mediaId,
    body: body('Hero one'),
  });

  const page = await visit(request, `/blog/${SLUG}`);
  expect(page.status).toBe(200);
  expect(page.html).toContain('Hello Nuxt</h1>');
  expect(page.html).toContain('Hero one</h2>');
  expect(page.html).toContain('<strong>Server text</strong>');
  expect(page.html).toMatch(new RegExp(`<img class="cover" src="${GENGA}/media/[^"]+"`));
  expect(page.html).not.toContain('data-genga-block-id="');
  expect(page.headers['cache-control']).toBe('public, max-age=0, must-revalidate');
  expect(page.headers['etag']).toMatch(/^"/);
  const read = `/api/_genga/page?collection=posts&slug=${SLUG}`;
  // The webhook of the publish can arrive after the first read: read until the cache keeps it.
  await expect
    .poll(async () => (await request.get(`${SITE}${read}`)).headers()['x-genga-cache'], { timeout: 5_000 })
    .toBe('HIT');
});

test('a publish purges the cached read within 5 seconds, without a restart', async ({ request }) => {
  await saveAndPublish(postId, {
    title: 'Hello again',
    slug: SLUG,
    publishedDate: '2026-12-04',
    cover: mediaId,
    body: body('Hero two'),
  });
  await expect
    .poll(async () => (await visit(request, `/blog/${SLUG}`)).html, { timeout: 5_000, intervals: [250] })
    .toContain('Hello again</h1>');
});

test('the editor preview follows each keystroke', async () => {
  await admin.goto(`${GENGA}/admin/collections/posts/${postId}`);
  const frame = admin.frameLocator(FRAME);
  await expect(frame.locator('h1')).toHaveText('Hello again');
  await expect(frame.locator('[data-genga-block-id]')).toHaveCount(2);
  const inFrame = admin.frames().find((candidate) => candidate.url().startsWith(SITE));
  expect(inFrame, 'the preview frame is open').toBeTruthy();
  // The bridge moves the token from the address bar to memory.
  expect(new URL(inFrame!.url()).searchParams.has('genga-token')).toBe(false);

  await admin.getByRole('textbox', { name: 'Title' }).first().fill('Typed in the editor');
  // The page renders the draft of the editor at once, before any save.
  await expect(frame.locator('h1')).toHaveText('Typed in the editor', { timeout: 2_000 });
  await expect.poll(() => frame.locator('title').textContent(), { timeout: 2_000 }).toBe('Typed in the editor');

  await admin.getByRole('button', { name: /Hero/, expanded: false }).first().click();
  await admin.getByRole('textbox', { name: 'Title' }).nth(1).fill('Live hero');
  await expect(frame.locator(`[data-genga-block-id="${heroId}"] h2`)).toHaveText('Live hero', { timeout: 2_000 });
});

test('a visitor still sees the published post', async ({ request }) => {
  const page = await visit(request, `/blog/${SLUG}`);
  expect(page.html).toContain('Hello again</h1>');
  expect(page.html).not.toContain('Typed in the editor');
});

test('a preview checks the token, and is never cached', async ({ request }) => {
  const bad = await visit(request, `/blog/${SLUG}?genga-preview=${postId}&genga-token=bad.token`);
  expect(bad.status).toBe(404);
  // The error page of Nuxt sends its own `no-cache`.
  expect(bad.headers['cache-control']).toMatch(/no-cache|no-store/);

  const { preview } = await call('GET', `/documents/${postId}/preview`);
  const url = new URL(preview.url);
  expect(url.origin).toBe(SITE);
  // The live preview shows each keystroke before the autosave: wait until the draft is saved.
  await expect
    .poll(async () => (await visit(request, `${url.pathname}${url.search}`)).html, { timeout: 10_000 })
    .toContain('Typed in the editor</h1>');
  const page = await visit(request, `${url.pathname}${url.search}`);
  expect(page.status).toBe(200);
  expect(page.headers['cache-control']).toBe('private, no-store');
  expect(page.headers['referrer-policy']).toBe('no-referrer');
});

test('a client navigation in the preview frame keeps the token in memory', async () => {
  const frame = admin.frames().find((candidate) => candidate.url().startsWith(SITE));
  expect(frame, 'the preview frame is open').toBeTruthy();
  const { preview } = await call('GET', `/documents/${postId}/preview`);
  const token = new URL(preview.url).searchParams.get('genga-token')!;
  const read = admin.waitForResponse(
    (response) =>
      response.url().startsWith(`${SITE}/api/_genga/page`) &&
      new URL(response.url()).searchParams.get('genga-token') === token,
  );
  // The message that the editor sends before a token expires, then a reload of the draft by the router.
  await admin
    .locator(FRAME)
    .evaluate(
      (element: HTMLIFrameElement, { documentId, token, site }) =>
        element.contentWindow!.postMessage({ type: 'genga:token', documentId, token }, site),
      { documentId: postId, token, site: SITE },
    );
  await frame!.evaluate(async (path) => {
    type Router = { push(to: string): Promise<void> };
    const root = document.querySelector('#__nuxt') as unknown as {
      __vue_app__: { config: { globalProperties: { $router: Router } } };
    };
    const router = root.__vue_app__.config.globalProperties.$router;
    await router.push('/');
    await router.push(path);
  }, `/blog/${SLUG}?genga-preview=${postId}`);
  expect((await read).status()).toBe(200);
  await expect(admin.frameLocator(FRAME).locator('h1')).toHaveText('Typed in the editor');
});

test('a slug change redirects the old URL permanently', async ({ request }) => {
  await saveAndPublish(postId, {
    title: 'Hello again',
    slug: RENAMED,
    publishedDate: '2026-12-04',
    cover: mediaId,
    body: body('Hero two'),
  });
  await expect
    .poll(async () => (await visit(request, `/blog/${SLUG}`)).status, { timeout: 5_000, intervals: [250] })
    .toBe(301);
  expect((await visit(request, `/blog/${SLUG}`)).headers['location']).toBe(`/blog/${RENAMED}`);
  expect((await visit(request, `/blog/${RENAMED}`)).html).toContain('Hello again</h1>');
});
