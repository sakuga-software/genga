import { createHash, randomBytes } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { watchCsp, type CspWatch } from './csp';
import { checkScreen, systemScheme, textTokenPairs, tokenContrasts } from './theme';

const SITE = process.env.E2E_SITE_URL ?? 'http://localhost:3920';
const SETUP_URL = process.env.E2E_SETUP_URL ?? '';
const EMAIL = 'admin@example.com';
const PASSWORD = 'a-long-e2e-password';
const SLUG = `hello-${Date.now().toString(36)}`;

/** A PNG of 1 × 1 pixel. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** A PNG of 1 × 1 pixel with its own color: the library keeps one file for the same bytes. */
function pngOf(index: number): Buffer {
  const chunk = (type: string, body: Buffer) => {
    const typed = Buffer.concat([Buffer.from(type), body]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    const check = Buffer.alloc(4);
    check.writeUInt32BE(crc32(typed));
    return Buffer.concat([length, typed, check]);
  };
  const header = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
  const pixel = Buffer.from([0, index & 0xff, (index >> 8) & 0xff, 0x80, 0xff]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixel)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;
let csp: CspWatch;
let editorUrl = '';

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({ colorScheme: systemScheme() });
  csp = await watchCsp(context);
  page = await context.newPage();
});

test.afterEach(() => {
  csp.expectNoViolation();
});

test.afterAll(async () => {
  await context?.close();
});

test('the shell has no inline script and a strict CSP', async ({ request }) => {
  const response = await request.get(`${SITE}/admin/login`);
  expect(response.status()).toBe(200);
  const policy = response.headers()['content-security-policy'];
  expect(policy).toContain("script-src 'self'");
  expect(policy).toContain("style-src 'self'");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).not.toContain('unsafe-inline');
  expect(response.headers()['cache-control']).toBe('private, no-store');
  const html = await response.text();
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
  const script = /src="(\/admin\/_app\/main-[^"]+\.js)"/.exec(html)?.[1] as string;
  const asset = await request.get(`${SITE}${script}`);
  expect(asset.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
});

test('the setup link creates the first admin', async () => {
  expect(SETUP_URL, 'E2E_SETUP_URL').not.toBe('');
  await page.goto(SETUP_URL);
  await expect(page.getByRole('heading', { name: 'Create the first administrator' })).toBeVisible();
  await checkScreen(page, 'setup');
  await page.getByLabel('Name').fill('Admin');
  await expect(page.getByLabel('Email')).toHaveValue(EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm the password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create the account' }).click();
  await expect(page.getByRole('heading', { name: /^Hello/ })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/admin');
  await checkScreen(page, 'dashboard');
});

test('the login page refuses a wrong password, then opens the page in next', async () => {
  await page.getByRole('button', { name: /Sign out/ }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.goto(`${SITE}/admin/media`);
  await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin%2Fmedia$/);
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Wrong email or password.')).toBeVisible();
  await checkScreen(page, 'login');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/media$/);
  await expect(page.getByRole('heading', { name: 'Media', level: 1 })).toBeVisible();
});

test('a media file uploads in the library', async () => {
  const upload = page.waitForResponse(
    (response) => response.url().endsWith('/admin/api/media') && response.request().method() === 'POST',
  );
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: PNG });
  expect((await upload).status()).toBe(201);
  await expect(page.getByText('pixel.png').first()).toBeVisible();
  await expect(page.locator('img[src^="/media/"]').first()).toBeVisible();
  await checkScreen(page, 'media');
});

test('the editor saves the draft and the preview follows the title', async () => {
  await page.goto(`${SITE}/admin/collections/posts`);
  await page.getByRole('button', { name: /New post/ }).click();
  await expect(page.getByLabel('Title', { exact: true })).toBeVisible();
  editorUrl = page.url();
  await page.getByLabel('Title', { exact: true }).fill('Hello from the end-to-end test');
  await page.getByLabel('Slug', { exact: true }).fill(SLUG);
  await page.getByLabel('Publication date').fill('2026-11-28');
  const preview = page.frameLocator('iframe[title]').first();
  await expect(preview.getByRole('heading', { name: 'Hello from the end-to-end test' })).toBeVisible();
  const autosave = page.waitForResponse(
    (response) => response.url().endsWith('/draft') && response.request().method() === 'PUT' && response.ok(),
  );
  await page.getByLabel('Title', { exact: true }).fill('Hello, live preview');
  await expect(preview.getByRole('heading', { name: 'Hello, live preview' })).toBeVisible();
  const saved = await (await autosave).json();
  expect(saved.draftRev).toBeGreaterThan(0);
  await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible();
  await checkScreen(page, 'editor');
});

test('publish puts the post on the site, and the versions list it', async ({ request }) => {
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Published on the site.').first()).toBeVisible();
  const published = await request.get(`${SITE}/blog/${SLUG}`);
  expect(published.status()).toBe(200);
  expect(await published.text()).toContain('Hello, live preview');
  await page.getByRole('button', { name: 'Versions' }).click();
  const drawer = page.getByRole('dialog', { name: 'Versions' });
  await expect(drawer.getByText('Live')).toBeVisible();
  await checkScreen(page, 'versions');
  await page.keyboard.press('Escape');
});

test('a reload keeps the editor, and the collection lists the post', async () => {
  await page.goto(editorUrl);
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Hello, live preview');
  await page.goto(`${SITE}/admin/collections/posts?status=published`);
  await expect(page.getByRole('link', { name: /Hello, live preview/ })).toBeVisible();
  await checkScreen(page, 'collection');
});

test('a global opens from the sidebar, publishes to the site, and keeps its editor on reload', async ({ request }) => {
  await page.goto(`${SITE}/admin`);
  await page.getByRole('link', { name: 'Site settings' }).first().click();
  await expect(page).toHaveURL(`${SITE}/admin/globals/site`);
  await expect(page.getByRole('heading', { name: 'Site settings' })).toBeVisible();
  const tagline = page.getByLabel('Tagline');
  await expect(tagline).toHaveValue('A site made with Genga.');
  await expect(page.getByLabel('Slug', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'More actions' })).toHaveCount(0);
  const autosave = page.waitForResponse(
    (response) => response.url().endsWith('/draft') && response.request().method() === 'PUT' && response.ok(),
  );
  await tagline.fill('Notes from the end-to-end test.');
  await autosave;
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Published on the site.').first()).toBeVisible();
  expect(await (await request.get(`${SITE}/`)).text()).toContain('Notes from the end-to-end test.');
  await checkScreen(page, 'global');

  await page.reload();
  await expect(page.getByLabel('Tagline')).toHaveValue('Notes from the end-to-end test.');
  await page.getByRole('link', { name: 'Back to the dashboard' }).click();
  await expect(page).toHaveURL(`${SITE}/admin`);
});

test('a restore and a reload after a conflict show the new draft in every field', async () => {
  const numbers = (readingTime: number, sourceYear: number, quoteYear: number) => ({
    readingTime,
    sources: [{ _id: 'source-1', title: 'Annual report', year: sourceYear }],
    body: [{ _id: 'quote-1', _type: 'quote', quote: 'Numbers tell.', author: 'Ada', year: quoteYear }],
  });
  const created = await page.request.post(`${SITE}/admin/api/documents`, {
    headers: { origin: SITE },
    data: { collection: 'posts', data: { title: 'Numbers before', ...numbers(5, 2020, 1999) } },
  });
  expect(created.status()).toBe(201);
  const { id, slug } = (await created.json()) as { id: string; slug: string };
  await page.goto(`${SITE}/admin/collections/posts/${id}`);

  const readingTime = page.getByLabel('Reading time');
  const sourceYear = page.getByRole('group', { name: 'Sources' }).getByLabel('Year');
  const quoteYear = page.locator('#block-quote-1-body').getByLabel('Year');
  const slugInput = page.getByLabel('Slug', { exact: true });
  const expectNumbers = async (values: [string, string, string]) => {
    await expect(readingTime).toHaveValue(values[0]);
    await expect(sourceYear).toHaveValue(values[1]);
    await expect(quoteYear).toHaveValue(values[2]);
  };
  // The autosave that sends a value: the next steps read the draft on the server.
  const autosaveOf = (value: string) =>
    page.waitForResponse(
      (response) =>
        response.url().endsWith('/draft') &&
        response.request().method() === 'PUT' &&
        response.ok() &&
        (response.request().postData() ?? '').includes(value),
    );
  await page.getByRole('button', { name: /^1\s*Quote/ }).click();
  await expectNumbers(['5', '2020', '1999']);

  await page.getByRole('button', { name: 'Versions' }).click();
  const drawer = page.getByRole('dialog', { name: 'Versions' });
  await drawer.getByRole('button', { name: 'Save a version' }).click();
  await expect(drawer.getByRole('button', { name: /^Restore the version from/ })).toHaveCount(1);
  await page.keyboard.press('Escape');

  // The slug written by hand stops following the title, until the restore brings back the generated one.
  const edited = autosaveOf('a-hand-written-slug');
  await readingTime.fill('25');
  await sourceYear.fill('2021');
  await quoteYear.fill('2001');
  await slugInput.fill('a-hand-written-slug');
  await edited;

  await page.getByRole('button', { name: 'Versions' }).click();
  await drawer.getByRole('button', { name: /^Restore the version from/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('Version restored in the draft.').first()).toBeVisible();
  await expectNumbers(['5', '2020', '1999']);
  await expect(slugInput).toHaveValue(slug);
  await page.getByLabel('Title', { exact: true }).fill('Numbers after');
  await expect(slugInput).toHaveValue('numbers-after');
  const excerptSaved = autosaveOf('After the restore.');
  await page.getByLabel('Excerpt').fill('After the restore.');
  await excerptSaved;

  // Another editor saves a draft: the next autosave of this page conflicts.
  const current = await page.request.get(`${SITE}/admin/api/documents/${id}`);
  const { document } = (await current.json()) as {
    document: { draft: Record<string, unknown>; draftRev: number };
  };
  const theirs = await page.request.put(`${SITE}/admin/api/documents/${id}/draft`, {
    headers: { origin: SITE },
    data: { data: { ...document.draft, ...numbers(40, 2030, 2002) }, draftRev: document.draftRev },
  });
  expect(theirs.ok()).toBe(true);
  await page.getByLabel('Excerpt').fill('Mine, written at the same time.');
  const conflict = page.getByRole('alertdialog', { name: 'This document changed somewhere else' });
  await conflict.getByRole('button', { name: 'Reload their version' }).click();
  await expect(conflict).toBeHidden();
  await expectNumbers(['40', '2030', '2002']);
  await expect(page.getByLabel('Excerpt')).toHaveValue('After the restore.');

  const removed = await page.request.delete(`${SITE}/admin/api/documents/${id}`, { headers: { origin: SITE } });
  expect(removed.ok()).toBe(true);
});

test('the collection shows 100 documents, and loads the next ones on request', async () => {
  const created: string[] = [];
  for (let index = 0; index < 101; index += 1) {
    const response = await page.request.post(`${SITE}/admin/api/documents`, {
      headers: { origin: SITE },
      data: { collection: 'posts', data: { title: `Bulk ${index}` } },
    });
    expect(response.status()).toBe(201);
    created.push(((await response.json()) as { id: string }).id);
  }
  await page.goto(`${SITE}/admin/collections/posts`);
  const oldest = page.getByRole('link', { name: /Hello, live preview/ });
  await expect(page.getByText(/^100 of \d+ shown$/)).toBeVisible();
  await expect(oldest).toHaveCount(0);

  const loadMore = page.getByRole('button', { name: 'Load more' });
  await loadMore.focus();
  await page.keyboard.press('Enter');
  await expect(oldest).toBeVisible();
  await expect(loadMore).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: /more documents? loaded/ })).toHaveCount(1);
  await expect(page.getByRole('row', { name: /^Bulk 0 / })).toBeFocused();
  await checkScreen(page, 'collection-more');

  // The later passes find the post on the first page.
  for (const id of created) {
    const response = await page.request.delete(`${SITE}/admin/api/documents/${id}`, { headers: { origin: SITE } });
    expect(response.ok()).toBe(true);
  }
});

test('the library and the picker load the next media, and an upload keeps the pages loaded', async () => {
  const created: string[] = [];
  for (let index = 0; index < 101; index += 1) {
    const response = await page.request.post(`${SITE}/admin/api/media`, {
      headers: { origin: SITE },
      multipart: { file: { name: `bulk-${index}.png`, mimeType: 'image/png', buffer: pngOf(index) } },
    });
    expect(response.status()).toBe(201);
    created.push(((await response.json()) as { media: { id: string } }).media.id);
  }
  await page.goto(`${SITE}/admin/media`);
  const oldest = page.getByRole('button', { name: /^pixel\.png/ });
  await expect(page.getByText(/^100 of \d+ shown$/)).toBeVisible();
  await expect(oldest).toHaveCount(0);

  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(oldest).toBeVisible();
  await expect(page.getByRole('button', { name: /^bulk-0\.png/ })).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: /more files? loaded/ })).toHaveCount(1);

  // The upload adds the file in place: the page loaded after the first one stays.
  const upload = page.waitForResponse(
    (response) => response.url().endsWith('/admin/api/media') && response.request().method() === 'POST',
  );
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'late.png', mimeType: 'image/png', buffer: pngOf(4242) });
  const uploaded = await upload;
  expect(uploaded.status()).toBe(201);
  created.push(((await uploaded.json()) as { media: { id: string } }).media.id);
  await expect(page.getByRole('button', { name: /^late\.png/ })).toBeVisible();
  await expect(oldest).toBeVisible();
  await checkScreen(page, 'media-more');

  await page.goto(editorUrl);
  await page.getByRole('button', { name: 'Choose: Cover image' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose a media file' });
  await expect(picker.getByRole('button', { name: /^late\.png/ })).toBeVisible();
  await expect(picker.getByRole('button', { name: /^pixel\.png/ })).toHaveCount(0);
  await picker.getByRole('button', { name: 'Load more' }).click();
  await expect(picker.getByRole('button', { name: /^pixel\.png/ })).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Load more' })).toBeHidden();
  await expect(picker.getByRole('button', { name: /^bulk-1\.png/ })).toBeFocused();
  await picker.getByRole('button', { name: 'Cancel' }).click();

  // The later passes find the first file on the first page.
  for (const id of created) {
    const response = await page.request.delete(`${SITE}/admin/api/media/${id}`, { headers: { origin: SITE } });
    expect(response.ok()).toBe(true);
  }
});

test('an invitation gives a one-time link', async () => {
  await page.goto(`${SITE}/admin/users`);
  await page.getByLabel('Email').fill('author@example.com');
  await page.getByRole('button', { name: 'Create the invitation link' }).click();
  await expect(page.getByText(/\/admin\/setup\?token=/)).toBeVisible();
  await checkScreen(page, 'users', [page.getByText(/\/admin\/setup\?token=/)]);
});

test('a personal token shows once', async () => {
  await page.goto(`${SITE}/admin/tokens`);
  await page.getByLabel('Name').fill('e2e');
  await page.getByRole('button', { name: /Create the token/ }).click();
  await expect(page.getByText('Token created')).toBeVisible();
  await expect(page.getByText(/^gga_/)).toBeVisible();
  await checkScreen(page, 'tokens', [page.getByText(/^gga_/)]);
  await page.getByRole('button', { name: /^Revoke the token e2e/ }).click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm.getByRole('button', { name: 'Revoke' })).toBeVisible();
  await checkScreen(page, 'tokens-revoke', [page.getByText(/^gga_/)]);
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirm).toBeHidden();
});

test('the OAuth consent page gives a code to the client', async ({ request }) => {
  const callback = 'http://127.0.0.1:53999/callback';
  const registration = await request.post(`${SITE}/admin/api/oauth/register`, {
    data: { client_name: 'E2E client', redirect_uris: [callback], token_endpoint_auth_method: 'none' },
  });
  expect(registration.status()).toBe(201);
  const { client_id: clientId } = await registration.json();
  const challenge = createHash('sha256').update(randomBytes(32).toString('base64url')).digest('base64url');
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: callback,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'e2e-state',
    scope: 'read write',
    resource: `${SITE}/mcp`,
  });
  const response = await page.goto(`${SITE}/admin/oauth/authorize?${query}`);
  expect(response?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  await expect(page.getByRole('heading', { name: 'Allow access' })).toBeVisible();
  await expect(page.getByText('E2E client')).toBeVisible();
  await checkScreen(page, 'oauth-consent');
  // The client app: a page at the callback URL.
  await page.route(`${callback}?**`, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }));
  await page.getByRole('button', { name: 'Allow' }).click();
  await page.waitForURL(`${callback}?**`);
  const target = new URL(page.url());
  expect(target.searchParams.get('code')).toBeTruthy();
  expect(target.searchParams.get('state')).toBe('e2e-state');
});

test('the language menu turns the admin French for this browser, with French dates', async () => {
  await page.goto(`${SITE}/admin`);
  await expect(page.getByRole('heading', { name: /^Hello/ })).toBeVisible();
  await page
    .getByRole('button', { name: /Language/ })
    .first()
    .click();
  await page.getByRole('option', { name: 'Français' }).click();
  await expect(page.getByRole('heading', { name: /^Bonjour/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tableau de bord' }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('fr');
  await expect(page.getByText(/\d{1,2} [a-zéû]+\.? \d{4}/).first()).toBeVisible();
  const wrong = await page.request.post(`${SITE}/admin/api/session`, {
    headers: { origin: SITE, 'accept-language': 'fr' },
    data: { email: EMAIL, password: 'not-the-password' },
  });
  expect((await wrong.json()).message).toBe('Email ou mot de passe incorrect.');
  await page
    .getByRole('button', { name: /Langue/ })
    .first()
    .click();
  await page.getByRole('option', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: /^Hello/ })).toBeVisible();
});

test('the theme menu overrides the system, the server keeps the choice, and the preview keeps the system', async () => {
  const system = systemScheme();
  const chosen = system === 'dark' ? 'light' : 'dark';
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme ?? 'system');
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.goto(`${SITE}/admin`);
  await expect(page.getByRole('heading', { name: /^Hello/ })).toBeVisible();
  expect(await theme()).toBe('system');
  const systemBackground = await background();
  const menu = page.getByRole('radiogroup', { name: 'Theme' }).first();
  await expect(menu.getByRole('radio', { name: 'System' })).toBeChecked();
  await menu.getByRole('radio', { name: chosen === 'light' ? 'Light' : 'Dark' }).click();
  expect(await theme()).toBe(chosen);
  expect(await background()).not.toBe(systemBackground);

  const shell = await (await page.request.get(`${SITE}/admin`)).text();
  expect(shell).toContain(`<html lang="en" class="${chosen}" data-theme="${chosen}" data-genga-admin>`);
  await page.goto(editorUrl);
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Hello, live preview');
  expect(await theme()).toBe(chosen);
  await checkScreen(page, `editor-${chosen}-chosen`);
  const frame = page.frameLocator('iframe[title]').first();
  await expect(frame.getByRole('heading', { name: 'Hello, live preview' })).toBeVisible();
  const frameScheme = await frame
    .locator('html')
    .evaluate(() => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  expect(frameScheme, 'the preview follows the system, not the admin').toBe(system);

  const surfaces = [
    '--background',
    '--surface',
    '--surface-secondary',
    '--surface-tertiary',
    '--overlay',
    '--field-background',
  ];
  const focus = surfaces.map((back) => ({ front: '--focus', back }));
  const text = textTokenPairs();
  const ratios = await tokenContrasts(page, [...focus, ...text]);
  const low = [
    ...focus.map((pair, index) => ({ ...pair, ratio: ratios[index], min: 3 })),
    ...text.map((pair, index) => ({ ...pair, ratio: ratios[focus.length + index], min: 4.5 })),
  ].filter(({ ratio, min }) => ratio < min);
  expect(low, `contrast of the ${chosen} tokens`).toEqual([]);

  await page.goto(`${SITE}/admin`);
  await page.getByRole('radiogroup', { name: 'Theme' }).first().getByRole('radio', { name: 'System' }).click();
  expect(await theme()).toBe('system');
  const reset = await (await page.request.get(`${SITE}/admin`)).text();
  expect(reset).toContain('<html lang="en" data-genga-admin>');
});
