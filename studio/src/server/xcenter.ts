// SPDX-License-Identifier: AGPL-3.0-only
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createXCenterOIDC, type LoginTransaction, type Tokens } from '@xcenter-id/server';
import { createUserClient, XCenterError } from '@xcenter-id/client';
import { z } from 'zod';
import { auth, cookieToken, newSession, tokenHash, type AuthRequest } from './auth';
import { query, run, transaction, type Db } from './db';
import { ApiError, ownSite, type SiteRow } from './app';
import { parseDocument } from '../shared/schema';
import { staticArchive } from './publisher';
import { createGrantValidator, persistentSessionMs, type SessionGrant } from './xcenter-session';

const cookieName = 'persona_xcenter_flow';
const callbackPath = '/api/account/callback';
const settings = z.object({
  appearance: z.enum(['light', 'dark', 'system']),
  autoUpdate: z.boolean(),
});
const revision = z.int().nonnegative();
const timeout = () => ({ signal: AbortSignal.timeout(20_000) });
const issuer = 'https://id.xcenter.it';
const recentSignIn = () => new Date(Date.now() - 15 * 60_000).toISOString();

export async function hasRecentXCenterSession(db: Db, req: AuthRequest) {
  const stamp = new Date().toISOString();
  const [session] = await db.query(
    `SELECT sessions.id FROM sessions JOIN xcenter_sessions ON sessions.id=xcenter_sessions.id
     WHERE sessions.id=? AND sessions.user_id=? AND sessions.created_at>=? AND sessions.expires_at>?`,
    [req.sessionId, req.userId, recentSignIn(), stamp],
  );
  return Boolean(session);
}

type Flow = { login: LoginTransaction; link?: { sessionId: string; userId: string } };
type Link = { subject: string; display_name: string; user_id: string };

function cookie(req: Request) {
  return req.headers.cookie?.match(/(?:^|;\s*)persona_xcenter_flow=([a-f0-9]{64})(?:;|$)/)?.[1];
}

export function grantFromTokens(tokens: Tokens): SessionGrant {
  const seconds = tokens.expires_in;
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0)
    throw new Error('The account provider did not return a valid session expiry.');
  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + seconds * 1000,
    scopes: tokens.scope?.split(/\s+/).filter(Boolean) ?? [],
  };
}

export function installXCenter(
  app: Express,
  projectArchive: (site: SiteRow, userId: string) => Promise<Buffer>,
) {
  const clientId = process.env.XCENTER_CLIENT_ID;
  const clientSecret = process.env.XCENTER_CLIENT_SECRET;
  const callback = process.env.XCENTER_REDIRECT_URI;
  const key = Buffer.from(process.env.PERSONA_XCENTER_STORAGE_KEY || '', 'base64');
  const origin = process.env.APP_ORIGIN;
  const enabled = Boolean(
    clientId &&
    clientSecret &&
    key.length === 32 &&
    origin?.startsWith('https://') &&
    callback === new URL(callbackPath, origin).href,
  );
  const flowLimits = rateLimit({ windowMs: 15 * 60_000, limit: 25 });
  const flowCookie = {
    httpOnly: true,
    secure: true,
    sameSite: 'lax' as const,
    path: callbackPath,
  };

  function seal(value: SessionGrant, owner: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(owner));
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(value), 'utf8'),
      cipher.final(),
    ]);
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
  }
  function unseal(value: string, owner: string): SessionGrant {
    const data = Buffer.from(value, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    decipher.setAAD(Buffer.from(owner));
    decipher.setAuthTag(data.subarray(12, 28));
    return JSON.parse(
      Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString(),
    );
  }
  const oidc = () =>
    createXCenterOIDC({
      file: false,
      clientId,
      clientSecret,
      redirectUri: callback,
      scopes: ['openid', 'profile', 'app_data', 'files_write', 'offline_access'],
    });

  async function link(userId: string) {
    return (await query<Link>('SELECT * FROM xcenter_links WHERE user_id=?', [userId]))[0];
  }
  function userClient(req: AuthRequest, scope: string) {
    const access = req.xcenterAccess;
    if (!access) throw new ApiError(401, 'Sign in with X-Center ID to access sync and Files.');
    if (!access.scopes.includes(scope))
      throw new ApiError(403, 'Sign in again with X-Center ID and allow the requested access.');
    return createUserClient({ clientId: clientId!, getAccessToken: () => access.accessToken });
  }

  app.get('/api/xcenter/config', (_req, res) =>
    res.json({ enabled, clientId: enabled ? clientId : null }),
  );
  if (!enabled) {
    app.locals.validateXCenterSession = async (id: string) => {
      const [grant] = await query(
        'SELECT session_id FROM xcenter_session_grants WHERE session_id=?',
        [id],
      );
      if (grant) throw new ApiError(503, 'X-Center ID is temporarily unavailable.');
    };
    app.post('/api/xcenter/sign-in', () => {
      throw new ApiError(
        503,
        'X-Center ID sign-in is unavailable. Local projects are still available.',
      );
    });
    return;
  }

  app.locals.validateXCenterSession = createGrantValidator({
    seal,
    unseal,
    refresh: async (token) => (await oidc()).refresh(token),
  });
  app.get('/api/xcenter/account', auth, async (req: AuthRequest, res) => {
    const linked = await link(req.userId!);
    if (!linked) return res.json({ name: null, username: null, picture: null });
    const details = { name: linked.display_name, username: null, picture: null };
    if (!req.xcenterAccess) return res.json(details);
    try {
      const current = await userClient(req, 'openid').userInfo(timeout());
      if (current.sub !== linked.subject) return res.json(details);
      res.json({
        name: current.name?.trim().slice(0, 100) || details.name,
        username: current.preferred_username?.trim().slice(0, 100) || null,
        picture: current.picture ? '/api/xcenter/account/avatar' : null,
      });
    } catch {
      res.json(details);
    }
  });
  app.get('/api/xcenter/account/avatar', auth, async (req: AuthRequest, res) => {
    const photo = await userClient(req, 'openid').avatar(timeout());
    const limit = 2 * 1024 * 1024;
    if (!photo.body || photo.headers.get('content-type')?.split(';')[0] !== 'image/jpeg') {
      await photo.body?.cancel();
      throw new ApiError(502, 'X-Center ID did not return a profile photo.');
    }
    const reader = photo.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new ApiError(502, 'The X-Center ID profile photo is too large.');
      }
      chunks.push(value);
    }
    res.type('image/jpeg').send(Buffer.concat(chunks, length));
  });
  async function start(res: Response, link?: Flow['link']) {
    const handle = randomBytes(32).toString('hex');
    const { url, transaction } = await (await oidc()).begin();
    const flow: Flow = { login: transaction, link };
    const stamp = new Date().toISOString();
    await run('DELETE FROM xcenter_flows WHERE expires_at<=?', [stamp]);
    await run('INSERT INTO xcenter_flows(id,payload,expires_at) VALUES(?,?,?)', [
      tokenHash(handle),
      JSON.stringify(flow),
      new Date(transaction.expiresAt).toISOString(),
    ]);
    res.cookie(cookieName, handle, { ...flowCookie, maxAge: 10 * 60_000 });
    res.json({ url: url.href });
  }
  app.post('/api/xcenter/link', flowLimits, auth, async (req: AuthRequest, res) => {
    if (await link(req.userId!))
      throw new ApiError(409, 'This workspace already uses X-Center ID.');
    await start(res, { userId: req.userId!, sessionId: req.sessionId! });
  });
  app.post('/api/xcenter/sign-in', flowLimits, async (req, res) => {
    const token = cookieToken(req);
    if (token) {
      const [current] = await query('SELECT id FROM sessions WHERE id=? AND expires_at>?', [
        tokenHash(token),
        new Date().toISOString(),
      ]);
      if (current) throw new ApiError(409, 'You are already signed in. Open Account Settings.');
    }
    await start(res);
  });
  app.get(callbackPath, flowLimits, async (req, res) => {
    res.set('Referrer-Policy', 'no-referrer');
    res.clearCookie(cookieName, flowCookie);
    try {
      const handle = cookie(req);
      if (!handle) throw new Error('Missing sign-in transaction.');
      const [row] = await query<{ payload: string }>(
        'DELETE FROM xcenter_flows WHERE id=? AND expires_at>? RETURNING payload',
        [tokenHash(handle), new Date().toISOString()],
      );
      if (!row) throw new Error('Expired sign-in transaction.');
      const flow: Flow = JSON.parse(row.payload);
      const callbackURL = new URL(callback!);
      callbackURL.search = new URL(req.originalUrl, origin).search;
      const { identity, tokens } = await (await oidc()).complete(callbackURL, flow.login);
      const grant = grantFromTokens(tokens);
      const name = (identity.name || identity.preferred_username || 'X-Center ID').slice(0, 100);
      const result = await transaction(async (db) => {
        const [linked] = await db.query<Pick<Link, 'user_id'>>(
          'SELECT user_id FROM xcenter_links WHERE issuer=? AND subject=?',
          [issuer, identity.sub],
        );
        if (flow.link) {
          if (linked) throw new Error('This X-Center ID already owns a workspace.');
          const { userId, sessionId } = flow.link;
          const [saved] = await db.query(
            `INSERT INTO xcenter_links (user_id,issuer,subject,display_name,grant)
             SELECT user_id,?,?,?,? FROM sessions WHERE id=? AND user_id=? AND expires_at>?
             ON CONFLICT DO NOTHING RETURNING user_id`,
            [issuer, identity.sub, name, '', sessionId, userId, new Date().toISOString()],
          );
          if (!saved) throw new Error('Workspace migration did not complete.');
          await db.run('DELETE FROM sessions WHERE user_id=?', [userId]);
          return { userId };
        }
        if (linked) {
          await db.run("UPDATE xcenter_links SET display_name=?,grant='' WHERE user_id=?", [
            name,
            linked.user_id,
          ]);
          return { userId: linked.user_id };
        }
        // While any legacy workspace is unresolved, an unknown subject might be its owner.
        const [legacy] = await db.query(
          'SELECT users.id FROM users LEFT JOIN xcenter_links ON users.id=xcenter_links.user_id WHERE xcenter_links.user_id IS NULL LIMIT 1',
        );
        if (legacy) return { status: 'migration-needed' } as const;
        if (process.env.REGISTRATION_OPEN === 'false') return { status: 'closed' } as const;
        const userId = randomUUID();
        // Retain the old non-null columns for rollback and existing foreign keys.
        await db.run('INSERT INTO users(id,email,password,created_at) VALUES(?,?,?,?)', [
          userId,
          `xcenter:${userId}`,
          '!',
          new Date().toISOString(),
        ]);
        await db.run(
          'INSERT INTO xcenter_links(user_id,issuer,subject,display_name,grant) VALUES(?,?,?,?,?)',
          [userId, issuer, identity.sub, name, ''],
        );
        return { userId };
      });
      if (!result.userId) return res.redirect(303, `/?xcenter=${result.status}`);
      const maxAge = grant.refreshToken ? persistentSessionMs : grant.expiresAt - Date.now();
      await newSession(result.userId, req, res, maxAge, (sessionId) =>
        seal(grant, `${result.userId}:${sessionId}`),
      );
      res.redirect(303, '/?xcenter=connected');
    } catch {
      res.redirect(303, '/?xcenter=failed');
    }
  });
  const owner = (req: Request) => (req as Request & { userId: string }).userId;
  app.get('/api/xcenter/settings', auth, async (req, res) => {
    const user = userClient(req, 'app_data');
    try {
      const record = await user.records.get('settings', 'studio', timeout());
      res.json({ revision: record.revision, settings: settings.parse(record.data) });
    } catch (error) {
      if (error instanceof XCenterError && error.status === 404)
        res.json({ revision: 0, settings: null });
      else throw error;
    }
  });
  app.put('/api/xcenter/settings', auth, async (req, res) => {
    const input = z.object({ revision, settings }).parse(req.body);
    const user = userClient(req, 'app_data');
    res.json(
      await user.records.put(
        'settings',
        'studio',
        { public: false, data: input.settings },
        { ...timeout(), revision: input.revision },
      ),
    );
  });
  app.get('/api/xcenter/portfolios', auth, async (req, res) => {
    const cursor = z.string().max(500).optional().parse(req.query.cursor);
    const user = userClient(req, 'app_data');
    const page = await user.records.list('portfolios', { ...timeout(), cursor });
    res.json({
      portfolios: page.records.flatMap((record) => {
        const id = z.uuid().safeParse(record.id);
        const metadata = z.object({ name: z.string().min(1).max(120) }).safeParse(record.data);
        return id.success && metadata.success ? [{ id: id.data, name: metadata.data.name }] : [];
      }),
      nextCursor: page.nextCursor,
    });
  });
  app.get('/api/xcenter/portfolios/:id', auth, async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    const user = userClient(req, 'app_data');
    try {
      const record = await user.records.get('portfolios', id, timeout());
      res.json({ revision: record.revision, document: parseDocument(record.data) });
    } catch (error) {
      if (error instanceof XCenterError && error.status === 404)
        res.json({ revision: 0, document: null });
      else throw error;
    }
  });
  app.put('/api/xcenter/portfolios/:id', auth, async (req, res) => {
    const version = z.object({ revision }).parse(req.body).revision;
    const site = await ownSite(owner(req), String(req.params.id));
    const document = parseDocument(JSON.parse(site.document));
    const user = userClient(req, 'app_data');
    res.json(
      await user.records.put(
        'portfolios',
        site.id,
        { public: false, data: JSON.parse(JSON.stringify(document)) },
        { ...timeout(), revision: version },
      ),
    );
  });
  app.post('/api/xcenter/exports/:id', auth, async (req, res) => {
    const user = userClient(req, 'files_write');
    const site = await ownSite(owner(req), String(req.params.id));
    const format = z.enum(['static', 'project']).parse(req.body?.format);
    const zip =
      format === 'project'
        ? await projectArchive(site, owner(req))
        : await staticArchive(parseDocument(JSON.parse(site.document)), owner(req));
    const name = `persona-${site.id}-v${site.version}-${format}.zip`;
    const file =
      zip.length <= 2 * 1024 * 1024
        ? await user.files.upload({ name, content: zip.toString('base64') }, timeout())
        : await user.files.uploadChunks(
            { name, size: zip.length },
            (offset, size) => zip.subarray(offset, offset + size).toString('base64'),
            { signal: AbortSignal.timeout(120_000) },
          );
    res.json({ id: file.id });
  });
}
