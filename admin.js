import { db } from './db.js';
import { hashPassword } from './passwords.js';

export async function ensureAdmin() {
  const findAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  if (findAdmin.get()) return;

  const username = (process.env.ADMIN_USERNAME || '').trim();
  const password = process.env.ADMIN_PASSWORD || '';

  if (!username || password.length < 12) {
    throw new Error(
      'لإنشاء حساب المدير، اضبط ADMIN_USERNAME وADMIN_PASSWORD في Railway. كلمة المرور يجب أن تكون 12 حرفًا على الأقل.'
    );
  }

  const passwordHash = await hashPassword(password);

  db.prepare(`
    INSERT INTO users (username, password_hash, role)
    SELECT ?, ?, 'admin'
    WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')
  `).run(username, passwordHash);
}
