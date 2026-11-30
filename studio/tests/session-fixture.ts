import type { Db } from '../src/server/db';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

export async function seedSession(
  db: Db,
  email: string,
  options: { managed?: boolean; subject?: string } = {},
) {
  const userId = randomUUID();
  const token = randomBytes(32).toString('hex');
  const sessionId = createHash('sha256').update(token).digest('hex');
  const created = new Date().toISOString();
  await db.run('INSERT INTO users(id,email,password,created_at) VALUES(?,?,?,?)', [
    userId,
    email,
    '!',
    created,
  ]);
  await db.run('INSERT INTO sessions(id,user_id,created_at,expires_at,label) VALUES(?,?,?,?,?)', [
    sessionId,
    userId,
    created,
    new Date(Date.now() + 3600_000).toISOString(),
    'Fixture browser',
  ]);
  if (options.managed) {
    await db.run(
      'INSERT INTO xcenter_links(user_id,issuer,subject,display_name,grant) VALUES(?,?,?,?,?)',
      [userId, 'https://id.xcenter.it', options.subject || userId, 'Fixture account', 'fixture'],
    );
    await db.run('INSERT INTO xcenter_sessions(id) VALUES(?)', [sessionId]);
  }
  return { cookie: `persona_session=${token}`, userId, sessionId };
}
