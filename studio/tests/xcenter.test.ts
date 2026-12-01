// SPDX-License-Identifier: AGPL-3.0-only
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import request from 'supertest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import JSZip from 'jszip';
import { seedSession } from './session-fixture';

const provider = vi.hoisted(() => ({
  complete: vi.fn(),
  refresh: vi.fn(),
  userInfo: vi.fn(),
  avatar: vi.fn(),
  get: vi.fn(),
  put: vi.fn(),
  upload: vi.fn(),
}));
vi.mock('@xcenter-id/server', async (original) => ({
  ...(await original<typeof import('@xcenter-id/server')>()),
  createXCenterOIDC: async () => ({
    begin: async () => ({
      url: new URL('https://id.xcenter.it/auth'),
      transaction: { state: 'test-state', expiresAt: Date.now() + 60_000 },
    }),
    complete: provider.complete,
    refresh: provider.refresh,
  }),
}));
vi.mock('@xcenter-id/client', async (original) => ({
  ...(await original<typeof import('@xcenter-id/client')>()),
  createUserClient: () => ({
    records: { get: provider.get, put: provider.put },
    userInfo: provider.userInfo,
    avatar: provider.avatar,
    files: { upload: provider.upload },
  }),
}));

const origin = 'https://persona.example.test';
const callback = '/api/account/callback';
const csrf = { Origin: origin };
let temp: string;
let app: ReturnType<typeof import('../src/server/app').createApp>;
let db: typeof import('../src/server/db');

beforeAll(async () => {
  temp = await mkdtemp(path.join(tmpdir(), 'persona-xcenter-test-'));
  vi.stubEnv('DATA_DIR', temp);
  vi.stubEnv('APP_ORIGIN', origin);
  vi.stubEnv('PUBLIC_ORIGIN', 'https://sites.example.test');
  vi.stubEnv('XCENTER_CLIENT_ID', 'test-client');
  vi.stubEnv('XCENTER_CLIENT_SECRET', 'test-only-secret');
  vi.stubEnv('XCENTER_REDIRECT_URI', origin + callback);
  vi.stubEnv('PERSONA_XCENTER_STORAGE_KEY', randomBytes(32).toString('base64'));
  db = await import('../src/server/db');
  await db.migrate();
  app = (await import('../src/server/app')).createApp();
});
afterAll(async () => {
  await db.closeDb();
  vi.unstubAllEnvs();
  await rm(temp, { recursive: true, force: true });
});

const cookie = (response: request.Response, prefix = 'persona_xcenter_flow=') =>
  (response.headers['set-cookie'] as unknown as string[])
    .find((value) => value.startsWith(prefix))!
    .split(';')[0];
const finish = (flow: string) =>
  request(app)
    .get(callback + '?code=example&state=test-state')
    .set('Cookie', flow)
    .expect(303);
const begin = async () =>
  cookie(await request(app).post('/api/xcenter/sign-in').set(csrf).expect(200));
const counts = () => db.query<{ id: string }>('SELECT id FROM users');

it('migrates a legacy workspace in place and prevents new identities until migration is complete', async () => {
  const owner = await seedSession(db, 'persona-owner@example.test');
  const portfolio = (
    await request(app)
      .post('/api/websites')
      .set(csrf)
      .set('Cookie', owner.cookie)
      .send({ name: 'Existing portfolio', template: 'minimal' })
      .expect(201)
  ).body;
  provider.complete.mockResolvedValue({
    identity: { sub: 'test-subject', name: 'Studio owner' },
    tokens: {
      access_token: 'fixture-provider-token',
      expires_in: 900,
      scope: 'openid app_data files_write',
    },
  });
  expect((await finish(await begin())).headers.location).toBe('/?xcenter=migration-needed');
  expect(await counts()).toHaveLength(1);
  await request(app).post('/api/xcenter/link').set(csrf).expect(401);
  await request(app).post('/api/xcenter/link').set('Cookie', owner.cookie).expect(403);
  const flow = cookie(
    await request(app).post('/api/xcenter/link').set(csrf).set('Cookie', owner.cookie).expect(200),
  );
  await request(app)
    .get(callback)
    .set('Cookie', owner.cookie)
    .expect(303)
    .expect('Location', '/?xcenter=failed');
  const migrated = await finish(flow);
  expect(migrated.headers.location).toBe('/?xcenter=connected');
  expect((await finish(flow)).headers.location).toBe('/?xcenter=failed');
  await request(app).get('/api/auth/me').set('Cookie', owner.cookie).expect(401);
  expect(
    String(
      (await db.query<{ grant: string }>('SELECT grant FROM xcenter_session_grants'))[0].grant,
    ),
  ).not.toContain('fixture-provider-token');

  const signedIn = await finish(await begin());
  expect(signedIn.headers.location).toBe('/?xcenter=connected');
  expect(signedIn.headers['set-cookie']).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/^persona_session=.*; HttpOnly; Secure; SameSite=Strict/),
    ]),
  );
  const session = cookie(signedIn, 'persona_session=');
  const me = await request(app).get('/api/auth/me').set('Cookie', session).expect(200);
  expect(me.body).toEqual({ id: owner.userId, email: null, name: 'Studio owner' });
  await request(app).get(`/api/websites/${portfolio.id}`).set('Cookie', session).expect(200);
  expect(await counts()).toHaveLength(1);
  expect(await db.query('SELECT grant FROM xcenter_links')).toEqual([{ grant: '' }]);
  await request(app).post('/api/xcenter/link').set(csrf).set('Cookie', session).expect(409);
  provider.userInfo.mockResolvedValueOnce({
    sub: 'test-subject',
    name: 'Updated display name',
    preferred_username: 'studio-owner',
    picture: 'https://id.xcenter.it/v1/profile/avatar',
  });
  await request(app).get('/api/xcenter/account').set('Cookie', session).expect(200, {
    name: 'Updated display name',
    username: 'studio-owner',
    picture: '/api/xcenter/account/avatar',
  });
  provider.userInfo.mockResolvedValueOnce({ sub: 'other', preferred_username: 'private' });
  await request(app).get('/api/xcenter/account').set('Cookie', session).expect(200, {
    name: 'Studio owner',
    username: null,
    picture: null,
  });
  await request(app).get('/api/xcenter/account/avatar').expect(401);
  provider.avatar.mockResolvedValueOnce(
    new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
      headers: { 'Content-Type': 'image/jpeg' },
    }),
  );
  await request(app)
    .get('/api/xcenter/account/avatar')
    .set('Cookie', session)
    .expect(200)
    .expect('Content-Type', /image\/jpeg/)
    .expect('Cache-Control', 'no-store');
  provider.avatar.mockResolvedValueOnce(
    new Response('<p>Unexpected</p>', {
      headers: { 'Content-Type': 'text/html' },
    }),
  );
  await request(app).get('/api/xcenter/account/avatar').set('Cookie', session).expect(502);
  await request(app).delete('/api/xcenter/account').set(csrf).set('Cookie', session).expect(404);

  provider.put.mockResolvedValue({ revision: 3 });
  await request(app)
    .put('/api/xcenter/settings')
    .set(csrf)
    .set('Cookie', session)
    .send({ revision: 2, settings: { appearance: 'dark', autoUpdate: false } })
    .expect(200);
  expect(provider.put).toHaveBeenCalledWith(
    'settings',
    'studio',
    { public: false, data: { appearance: 'dark', autoUpdate: false } },
    expect.objectContaining({ revision: 2 }),
  );

  await request(app)
    .put(`/api/xcenter/portfolios/${portfolio.id}`)
    .set(csrf)
    .set('Cookie', session)
    .send({ revision: 0 })
    .expect(200);
  expect(provider.put).toHaveBeenCalledWith(
    'portfolios',
    portfolio.id,
    expect.objectContaining({ public: false }),
    expect.objectContaining({ revision: 0 }),
  );
  provider.upload.mockResolvedValue({ id: 'fixture-file' });
  await request(app)
    .post(`/api/xcenter/exports/${portfolio.id}`)
    .set(csrf)
    .set('Cookie', session)
    .send({ format: 'project' })
    .expect(200, { id: 'fixture-file' });
  const [file] = provider.upload.mock.calls[0];
  const zip = await JSZip.loadAsync(Buffer.from(file.content, 'base64'));
  expect(zip.file('persona.json')).toBeTruthy();
  provider.complete.mockResolvedValue({
    identity: { sub: 'test-subject', name: 'Studio owner' },
    tokens: { access_token: 'fixture-limited-token', expires_in: 900, scope: 'openid' },
  });
  const limited = cookie(await finish(await begin()), 'persona_session=');
  await request(app).get('/api/xcenter/settings').set('Cookie', limited).expect(403);
  await request(app).post('/api/auth/logout').set(csrf).set('Cookie', limited).expect(200);
  expect(await db.query('SELECT session_id FROM xcenter_session_grants')).toHaveLength(2);
  await request(app)
    .put('/api/xcenter/settings')
    .set(csrf)
    .set('Cookie', session)
    .send({ revision: 3, settings: { appearance: 'dark', autoUpdate: false } })
    .expect(200);
});

it('provisions once by provider subject and keeps equal display names isolated', async () => {
  const tokens = { access_token: 'fixture-token', expires_in: 900, scope: 'openid' };
  async function signIn(sub: string) {
    provider.complete.mockResolvedValue({ identity: { sub, name: 'Same name' }, tokens });
    const response = await finish(await begin());
    expect(response.headers.location).toBe('/?xcenter=connected');
    const session = cookie(response, 'persona_session=');
    return (await request(app).get('/api/auth/me').set('Cookie', session).expect(200)).body.id;
  }
  const a = await signIn('second-subject');
  expect(await signIn('second-subject')).toBe(a);
  expect(await signIn('third-subject')).not.toBe(a);
  expect(await counts()).toHaveLength(3);
});

it('renews a consented session once across concurrent account requests and retains its sibling', async () => {
  provider.complete.mockResolvedValue({
    identity: { sub: 'refresh-owner', name: 'Refresh account' },
    tokens: {
      access_token: 'nearly-expired',
      refresh_token: 'original-rotation-token',
      expires_in: 3,
      scope: 'openid app_data files_write',
    },
  });
  const session = cookie(await finish(await begin()), 'persona_session=');
  provider.complete.mockResolvedValue({
    identity: { sub: 'refresh-owner', name: 'Refresh account' },
    tokens: { access_token: 'second-browser-access', expires_in: 900, scope: 'openid app_data' },
  });
  const short = cookie(await finish(await begin()), 'persona_session=');
  provider.refresh.mockImplementationOnce(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
    return {
      access_token: 'fresh-access',
      refresh_token: 'rotated-token',
      expires_in: 900,
      scope: 'openid',
    };
  });

  await Promise.all([
    request(app).get('/api/auth/me').set('Cookie', session).expect(200),
    request(app).get('/api/auth/sessions').set('Cookie', session).expect(200),
  ]);
  expect(provider.refresh).toHaveBeenCalledExactlyOnceWith('original-rotation-token');
  await request(app).get('/api/xcenter/settings').set('Cookie', session).expect(403);
  provider.get.mockResolvedValueOnce({
    revision: 1,
    data: { appearance: 'light', autoUpdate: true },
  });
  await request(app).get('/api/xcenter/settings').set('Cookie', short).expect(200);
});

it('ends a session after a lost refresh reply and does not retry the consumed token', async () => {
  provider.complete.mockResolvedValue({
    identity: { sub: 'lost-refresh-owner', name: 'Lost response account' },
    tokens: {
      access_token: 'stale-access',
      refresh_token: 'lost-response-token',
      expires_in: 3,
      scope: 'openid',
    },
  });
  const session = cookie(await finish(await begin()), 'persona_session=');
  provider.refresh.mockClear();
  provider.refresh.mockRejectedValueOnce(new Error('Connection interrupted'));
  await request(app).get('/api/auth/me').set('Cookie', session).expect(401);
  await request(app).get('/api/auth/me').set('Cookie', session).expect(401);
  expect(provider.refresh).toHaveBeenCalledExactlyOnceWith('lost-response-token');
  await request(app).post('/api/auth/logout').set(csrf).set('Cookie', session).expect(200);
});
