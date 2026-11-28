import { expect, test } from '@playwright/test';
import { watchCsp } from './csp';

const SITE = process.env.E2E_SITE_URL ?? 'http://localhost:3920';
const ADMIN = process.env.E2E_ADMIN_PATH ?? '/cms';

test('the admin works under a custom admin path', async ({ browser, request }) => {
  test.skip(ADMIN === '/admin', 'The run sets a custom admin path for this project.');
  const context = await browser.newContext();
  const csp = await watchCsp(context);
  const page = await context.newPage();
  await page.goto(`${SITE}${ADMIN}`);
  await expect(page).toHaveURL(new RegExp(`${ADMIN}/login\\?next=`));
  await page.getByLabel('Email').fill('admin@example.com');
  await page.getByLabel('Password').fill('a-long-e2e-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: /^Hello/ })).toBeVisible();
  await page.getByRole('link', { name: 'Blog' }).first().click();
  await page.getByRole('link', { name: /Hello, live preview/ }).click();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Hello, live preview');
  expect(new URL(page.url()).pathname.startsWith(`${ADMIN}/collections/posts/`)).toBe(true);
  csp.expectNoViolation();
  expect((await request.get(`${SITE}/admin/login`)).status()).toBe(404);
  await context.close();
});
