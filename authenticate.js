import { db } from './db.js';
import { verifyPassword } from './passwords.js';
import { createSession } from './sessions.js';

const findUser = db.prepare(`
  SELECT id, password_hash, status
  FROM users
  WHERE username = ?
`);

// نجري فحص كلمة المرور أيضًا عند غياب الاسم لتقليل فرق زمن الاستجابة.
const dummyHash = `scrypt-v1:${'00'.repeat(16)}:${'00'.repeat(64)}`;

export async function authenticate(username, password) {
  if (typeof username !== 'string' || typeof password !== 'string') {
    return null;
  }

  const name = username.trim();
  if (!name || !password) return null;

  const user = findUser.get(name);
  const matches = await verifyPassword(password, user?.password_hash ?? dummyHash);

  if (!matches || !user || user.status !== 'active') return null;

  return createSession(user.id);
}
