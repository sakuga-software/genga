import { expect, test } from '@playwright/test';
import { watchCsp } from './csp';

const SITE = process.env.E2E_SITE_URL ?? 'http://localhost:3920';
const ADMIN = process.env.E2E_ADMIN_PATH ?? '/cms';

test('the admin works under a custom admin path, in French from the config', async ({ browser, request }) => {
  test.skip(ADMIN === '/admin', 'The run sets a custom admin path for this project.');
  const context = await browser.newContext();
  const csp = await watchCsp(context);
  const page = await context.newPage();
  await page.goto(`${SITE}${ADMIN}`);
  await expect(page).toHaveURL(new RegExp(`${ADMIN}/login\\?next=`));
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('fr');
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  await page.getByLabel('Email').fill('admin@example.com');
  await page.getByLabel('Mot de passe').fill('not-the-password');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByText('Email ou mot de passe incorrect.')).toBeVisible();
  await page.getByLabel('Mot de passe').fill('a-long-e2e-password');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { name: /^Bonjour/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tableau de bord' }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Blog' }).first().click();
  await expect(page.getByText(/^\d+ documents?$/)).toBeVisible();
  await page.getByRole('link', { name: /Hello, live preview/ }).click();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Hello, live preview');
  await expect(page.getByRole('button', { name: 'Programmer' })).toBeVisible();
  await page.getByRole('button', { name: 'Versions' }).click();
  await expect(page.getByRole('dialog', { name: 'Versions' }).getByText('En ligne')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(new URL(page.url()).pathname.startsWith(`${ADMIN}/collections/posts/`)).toBe(true);
  await page.goto(`${SITE}${ADMIN}/media`);
  await expect(page.getByRole('heading', { name: 'Médias', level: 1 })).toBeVisible();
  await expect(page.getByText(/\d+ o/).first()).toBeVisible();
  csp.expectNoViolation();
  expect((await request.get(`${SITE}/admin/login`)).status()).toBe(404);
  await context.close();
});
