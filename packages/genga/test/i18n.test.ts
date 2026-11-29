import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createGenga, hashPassword, type Genga, type GengaOptions } from '../src/server';
import { localeFromHeader, normalizeLocale } from '../src/i18n';
import { objectSchema, validate } from '../src';
import { TEST_URL } from './global-setup';
import { createUser, request, SITE, testConfig } from './helpers';

const quiet = { info: () => {}, warn: () => {}, error: console.error };
const started: Genga[] = [];
let assetsDir: string;

function start(options: Partial<GengaOptions> = {}) {
  const genga = createGenga(testConfig, {
    databaseUrl: TEST_URL,
    siteUrl: SITE,
    secureCookies: false,
    scheduler: false,
    logger: quiet,
    adminAssetsDir: assetsDir,
    ...options,
  });
  started.push(genga);
  return genga;
}

beforeAll(async () => {
  assetsDir = await mkdtemp(path.join(tmpdir(), 'genga-i18n-'));
  await writeFile(path.join(assetsDir, 'genga-admin.json'), JSON.stringify({ script: 'main-a.js', style: 'a.css' }));
});

beforeEach(async () => {
  const genga = start();
  await genga.ready();
  await genga.sql`TRUNCATE genga_documents, genga_sessions, genga_users CASCADE`;
  genga.auth.resetRateLimits();
});

afterEach(async () => {
  await Promise.all(started.splice(0).map((genga) => genga.close()));
});

afterAll(async () => {
  await rm(assetsDir, { recursive: true, force: true });
});

describe('languages', () => {
  it('reads the first known language of Accept-Language', () => {
    expect(localeFromHeader(null, 'en')).toBe('en');
    expect(localeFromHeader('fr-FR,fr;q=0.9,en;q=0.8', 'en')).toBe('fr');
    expect(localeFromHeader('de-DE,de;q=0.9,fr;q=0.5', 'en')).toBe('fr');
    expect(localeFromHeader('de, it', 'fr')).toBe('fr');
    expect(localeFromHeader('fr;q=0.2, en;q=0.8', 'fr')).toBe('en');
    expect(localeFromHeader('fr;q=0', 'en')).toBe('en');
  });

  it('refuses an unknown admin locale at start', () => {
    expect(normalizeLocale(undefined)).toBe('en');
    expect(normalizeLocale(' FR ')).toBe('fr');
    expect(() => normalizeLocale('de')).toThrow(/not known/);
  });

  it('answers the admin API in the language of the request, else in the admin locale', async () => {
    const user = await createUser(start(), 'editor', 'lang@genga.test');
    const genga = start();
    await genga.sql`UPDATE genga_users SET password_hash = ${await hashPassword('a-long-password-1')} WHERE id = ${user.id}`;
    const login = (headers: Record<string, string>, instance = genga) =>
      instance.handle(
        request('/admin/api/session', {
          method: 'POST',
          headers: { origin: SITE, 'content-type': 'application/json', ...headers },
          body: JSON.stringify({ email: 'lang@genga.test', password: 'wrong-password' }),
        }),
      ) as Promise<Response>;
    expect((await (await login({})).json()).message).toBe('Wrong email or password.');
    genga.auth.resetRateLimits();
    expect((await (await login({ 'accept-language': 'fr-FR,fr;q=0.9' })).json()).message).toBe(
      'Email ou mot de passe incorrect.',
    );
    const french = start({ adminLocale: 'fr' });
    expect((await (await login({}, french)).json()).message).toBe('Email ou mot de passe incorrect.');
    expect((await (await login({ 'accept-language': 'en' }, french)).json()).message).toBe('Wrong email or password.');
  });

  it('translates the messages of validation issues', async () => {
    const genga = start();
    const editor = await createUser(genga, 'editor');
    const cookie = (await genga.auth.createSession(editor.id, request('/'))).split(';')[0];
    const created = await genga.documents.create(editor, 'journal', { title: 'Hello' });
    const draft = await genga.documents.get(editor, created.id);
    const save = (language: string) =>
      genga.handle(
        request(`/admin/api/documents/${created.id}/draft`, {
          method: 'PUT',
          headers: { cookie, origin: SITE, 'content-type': 'application/json', 'accept-language': language },
          body: JSON.stringify({
            data: { title: 'Hello', body: [{ _id: 'x', _type: 'nope' }] },
            draftRev: draft.draftRev,
          }),
        }),
      ) as Promise<Response>;
    const french = await (await save('fr')).json();
    expect(french.message).toBe('Données invalides.');
    expect(french.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ message: 'Bloc inconnu : nope' })]),
    );
    const english = await (await save('en')).json();
    expect(english.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ message: 'Unknown block: nope' })]),
    );
  });

  it('gives the messages of the public validate() in the language asked, English by default', () => {
    const fields = testConfig.collections.journal.fields;
    const english = validate(fields, { title: '' }, 'publish', {});
    const french = validate(fields, { title: '' }, 'publish', {}, 'fr');
    expect(english.ok || english.issues[0].message).toBe('This field is required.');
    expect(french.ok || french.issues[0].message).toBe('Ce champ est requis.');
  });

  it('gives the admin locale to the shell and to the page data', async () => {
    const genga = start({ adminLocale: 'fr' });
    const html = await ((await genga.handle(request('/admin/login'))) as Response).text();
    expect(html).toContain('<html lang="fr"');
    expect(html).toContain('<meta name="genga-admin-locale" content="fr">');
    expect(html).toContain('Chargement…');
    const page = await ((await genga.handle(request('/admin/api/session'))) as Response).json();
    expect(page.locale).toBe('fr');
    const english = await ((await start().handle(request('/admin/login'))) as Response).text();
    expect(english).toContain('<html lang="en"');
    expect(english).toContain('Loading…');
  });

  it('answers the deprecated route modules in the admin locale', async () => {
    const genga = start({ adminLocale: 'fr' });
    const editor = await createUser(genga, 'editor');
    const cookie = await genga.auth.createSession(editor.id, request('/'));
    const thrown = (await genga.admin
      .collection(request('/admin/collections/unknown', { cookie }), 'unknown')
      .catch((error: unknown) => error)) as Response;
    expect(await thrown.json()).toEqual({ message: 'Collection inconnue.', locale: 'fr' });
  });

  it('gives no message key to the code of the site', async () => {
    const genga = start();
    const editor = await createUser(genga, 'editor');
    const created = await genga.documents.create(editor, 'journal', { title: 'Hello' });
    const draft = await genga.documents.get(editor, created.id);
    const thrown = await genga.documents
      .saveDraft(editor, created.id, { title: 'Hello', body: [{ _id: 'x', _type: 'nope' }] }, draft.draftRev)
      .catch((error: unknown) => error);
    expect(JSON.stringify((thrown as { details: unknown }).details)).not.toContain('genga:');
    expect(JSON.stringify((thrown as { details: unknown }).details)).toContain('Unknown block: nope');
    const parsed = objectSchema(testConfig.collections.journal.fields, 'publish', {}).safeParse({ title: '' });
    expect(parsed.success).toBe(false);
    expect(JSON.stringify(parsed.error?.issues)).not.toContain('genga:');
    expect(JSON.stringify(parsed.error?.issues)).toContain('This field is required.');
  });

  it('answers the 503 of an unreachable database in the language of the request', async () => {
    const genga = start({ databaseUrl: 'postgres://genga:genga@127.0.0.1:1/none', adminLocale: 'fr' });
    const french = await ((await genga.handle(request('/admin/api/views/layout'))) as Response).json();
    expect(french.message).toBe('Le CMS ne joint pas sa base de données.');
    const english = await (
      (await genga.handle(request('/admin/api/views/layout', { headers: { 'accept-language': 'en' } }))) as Response
    ).json();
    expect(english.message).toBe('The CMS cannot reach its database.');
  });
});
