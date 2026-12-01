// SPDX-License-Identifier: AGPL-3.0-only
import { createSessionTokenSource, type Tokens } from '@xcenter-id/server';
import { query, transaction } from './db';
import type { SessionAccess, ValidateSession } from './auth';
import { ApiError } from './app';

export type SessionGrant = SessionAccess & { expiresAt: number; refreshToken?: string };
export const persistentSessionMs = 14 * 24 * 60 * 60 * 1000;

type Options = {
  seal: (grant: SessionGrant, context: string) => string;
  unseal: (ciphertext: string, context: string) => SessionGrant;
  refresh: (token: string) => Promise<Tokens>;
};

export function createGrantValidator({ seal, unseal, refresh }: Options): ValidateSession {
  const active = new Map<string, Promise<SessionAccess | undefined>>();
  const expired = () => new ApiError(401, 'Your X-Center ID session ended. Sign in again.');

  async function check(sessionId: string, userId: string): Promise<SessionAccess | undefined> {
    const [row] = await query<{ grant: string }>(
      'SELECT grant FROM xcenter_session_grants WHERE session_id=?',
      [sessionId],
    );
    // A legacy session has no grant. It can still open its existing workspace to migrate.
    if (!row) return undefined;
    let expected = row.grant;
    const context = `${userId}:${sessionId}`;
    const marker = 'refreshing:';
    async function replace(value: string) {
      const [saved] = await query(
        `UPDATE xcenter_session_grants SET grant=? WHERE session_id=? AND grant=?
         AND EXISTS (SELECT 1 FROM sessions WHERE id=? AND expires_at>?) RETURNING session_id`,
        [value, sessionId, expected, sessionId, new Date().toISOString()],
      );
      if (!saved) throw new ApiError(503, 'Session changed. Please retry.');
      expected = value;
    }
    if (expected.startsWith(marker) && Date.now() - Number(expected.slice(marker.length)) < 60_000)
      throw new ApiError(503, 'X-Center ID is renewing this session. Please retry.');

    let current: SessionGrant;
    let scopes: string[] | undefined;
    try {
      current = unseal(expected, context);
      const token = await createSessionTokenSource({
        withLock: (work) => work(), // check is already shared in this process.
        load: async () => current,
        refresh: async (oldToken) => {
          // Remove the stored token before sending it. A crash or lost reply cannot replay it.
          await replace(marker + Date.now());
          const next = await refresh(oldToken);
          scopes = next.scope?.split(/\s+/).filter(Boolean);
          return next;
        },
        save: async (next) => {
          current = { ...next, scopes: scopes ?? next.scopes };
          await replace(seal(current, context));
        },
      })();
      return { accessToken: token, scopes: current.scopes };
    } catch (error) {
      if (error instanceof ApiError && error.status === 503) throw error;
      await transaction(async (db) => {
        await db.run(
          'DELETE FROM sessions WHERE id=? AND EXISTS (SELECT 1 FROM xcenter_session_grants WHERE session_id=? AND grant=?)',
          [sessionId, sessionId, expected],
        );
      });
      throw expired();
    }
  }

  return async (sessionId, userId) => {
    const running = active.get(sessionId);
    if (running) return running;
    const pending = check(sessionId, userId);
    active.set(sessionId, pending);
    try {
      return await pending;
    } finally {
      active.delete(sessionId);
    }
  };
}
