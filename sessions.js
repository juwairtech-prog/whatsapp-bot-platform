import { createHash, randomBytes } from 'node:crypto';
import { db } from './db.js';

export const sessionLifetimeSeconds = 60 * 24 * 60 * 60; // 60 يومًا: تجربة تطبيق بلا تسجيل دخول متكرر

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);

  CREATE TRIGGER IF NOT EXISTS revoke_sessions_on_suspension
  AFTER UPDATE OF status ON users
  WHEN NEW.status = 'suspended'
  BEGIN
    DELETE FROM sessions WHERE user_id = NEW.id;
  END;
`);

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function createSession(userId) {
  const now = Math.floor(Date.now() / 1000);
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);

  const token = randomBytes(32).toString('hex');
  const result = db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    SELECT ?, id, ? FROM users WHERE id = ? AND status = 'active'
  `).run(tokenHash(token), now + sessionLifetimeSeconds, userId);

  return result.changes === 1 ? token : null;
}

export function getSessionUser(token) {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return null;

  return db.prepare(`
    SELECT users.id, users.username, users.role
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ?
      AND sessions.expires_at > ?
      AND users.status = 'active'
  `).get(tokenHash(token), Math.floor(Date.now() / 1000)) || null;
}

export function endSession(token) {
  if (typeof token === 'string' && /^[0-9a-f]{64}$/.test(token)) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));
  }
}
