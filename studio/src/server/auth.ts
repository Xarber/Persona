// Copyright (c) 2026 Persona contributors
// SPDX-License-Identifier: AGPL-3.0-only
import { randomBytes, createHash } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { query, transaction } from './db';
export const tokenHash = (t: string) => createHash('sha256').update(t).digest('hex');
export function cookieToken(req: Request) {
  const cookie = req.headers.cookie
    ?.split(';')
    .map((p) => p.trim())
    .find((p) => p.startsWith('persona_session='))
    ?.split('=')[1];
  return cookie || '';
}
export type SessionAccess = { accessToken: string; scopes: string[] };
export type ValidateSession = (id: string, userId: string) => Promise<SessionAccess | undefined>;
export type AuthRequest = Request & {
  userId?: string;
  sessionId?: string;
  xcenterAccess?: SessionAccess;
};
export const sessionCookie = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict' as const,
  path: '/',
};

export async function auth(req: AuthRequest, res: Response, next: NextFunction) {
  const token = cookieToken(req);
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' });
  const rows = await query<{ user_id: string; id: string }>(
    'SELECT user_id,id FROM sessions WHERE id=? AND expires_at>?',
    [tokenHash(token), new Date().toISOString()],
  );
  if (!rows[0]) return res.status(401).json({ error: 'Session expired. Sign in again.' });
  const validate: ValidateSession | undefined = req.app.locals.validateXCenterSession;
  if (validate) req.xcenterAccess = await validate(rows[0].id, rows[0].user_id);
  req.userId = rows[0].user_id;
  req.sessionId = rows[0].id;
  next();
}
export async function newSession(
  userId: string,
  req: Request,
  res: Response,
  maxAge: number,
  sealGrant: (sessionId: string) => string,
) {
  if (maxAge <= 0) throw new Error('Authentication expired.');
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  await transaction(async (db) => {
    const sessionId = tokenHash(token);
    await db.run('INSERT INTO sessions(id,user_id,created_at,expires_at,label) VALUES(?,?,?,?,?)', [
      sessionId,
      userId,
      new Date(now).toISOString(),
      new Date(now + maxAge).toISOString(),
      (req.headers['user-agent'] || 'Browser').slice(0, 200),
    ]);
    await db.run('INSERT INTO xcenter_sessions(id) VALUES(?)', [sessionId]);
    await db.run('INSERT INTO xcenter_session_grants(session_id,grant) VALUES(?,?)', [
      sessionId,
      sealGrant(sessionId),
    ]);
  });
  res.cookie('persona_session', token, {
    ...sessionCookie,
    maxAge,
  });
}
