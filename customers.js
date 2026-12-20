import { db } from './db.js';
import { hashPassword } from './passwords.js';

function requireAdmin(actorId) {
  const admin = db.prepare(`
    SELECT id FROM users
    WHERE id = ? AND role = 'admin' AND status = 'active'
  `).get(actorId);

  if (!admin) throw new Error('هذه العملية متاحة للمدير فقط.');
}

export function listCustomers(actorId) {
  requireAdmin(actorId);

  return db.prepare(`
    SELECT id, username, status, created_at
    FROM users
    WHERE role = 'customer'
    ORDER BY id DESC
  `).all();
}

export async function createCustomer(actorId, username, password) {
  requireAdmin(actorId);

  const name = typeof username === 'string' ? username.trim() : '';
  if (!name || name.length > 64) {
    throw new Error('أدخل اسم مستخدم من 1 إلى 64 حرفًا.');
  }

  if (typeof password !== 'string' || password.length < 12 || password.length > 256) {
    throw new Error('أدخل كلمة مرور من 12 إلى 256 حرفًا.');
  }

  const passwordHash = await hashPassword(password);
  requireAdmin(actorId);

  const result = db.prepare(`
    INSERT INTO users (username, password_hash, role)
    VALUES (?, ?, 'customer')
    ON CONFLICT(username) DO NOTHING
  `).run(name, passwordHash);

  if (result.changes === 0) throw new Error('اسم المستخدم مستخدم بالفعل.');
  return Number(result.lastInsertRowid);
}

export function setCustomerStatus(actorId, customerId, status) {
  requireAdmin(actorId);

  if (status !== 'active' && status !== 'suspended') {
    throw new Error('حالة الحساب غير صحيحة.');
  }

  const result = db.prepare(`
    UPDATE users SET status = ?
    WHERE id = ? AND role = 'customer'
  `).run(status, customerId);

  if (result.changes === 0) throw new Error('حساب العميل غير موجود.');
}
