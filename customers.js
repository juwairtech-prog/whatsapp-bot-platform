import { db, nowSec } from './db.js';
import { hashPassword, verifyPassword } from './passwords.js';

const DAY = 86400;

function requireAdmin(actorId) {
  const admin = db.prepare(`
    SELECT id FROM users
    WHERE id = ? AND role = 'admin' AND status = 'active'
  `).get(actorId);

  if (!admin) throw new Error('هذه العملية متاحة للمدير فقط.');
}

function validUsername(username) {
  const name = typeof username === 'string' ? username.trim() : '';
  if (!name || name.length > 64) throw new Error('أدخل اسم مستخدم من 1 إلى 64 حرفًا.');
  if (/\s/.test(name)) throw new Error('اسم المستخدم بدون مسافات.');
  return name;
}

function validPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 256) {
    throw new Error('كلمة المرور من 8 أحرف على الأقل.');
  }
  return password;
}

function cleanPhone(phone) {
  return String(phone || '').replace(/[^\d]/g, '').slice(0, 20);
}

function getCustomer(customerId) {
  const c = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'customer'").get(customerId);
  if (!c) throw new Error('حساب العميل غير موجود.');
  return c;
}

export function listCustomers(actorId, search = '') {
  requireAdmin(actorId);
  const q = `%${String(search).trim()}%`;
  return db.prepare(`
    SELECT u.id, u.username, u.status, u.created_at, u.expires_at, u.phone, u.note, u.last_login,
      (SELECT COUNT(*) FROM rules r WHERE r.user_id = u.id) AS rules_count,
      (SELECT COUNT(*) FROM ai_keys k WHERE k.user_id = u.id) AS keys_count,
      (SELECT COALESCE(SUM(replies), 0) FROM rules r WHERE r.user_id = u.id) AS replies
    FROM users u
    WHERE u.role = 'customer' AND (u.username LIKE ? OR u.phone LIKE ? OR u.note LIKE ?)
    ORDER BY u.id DESC
  `).all(q, q, q);
}

// ينشئ حسابًا؛ days = عدد أيام الاشتراك (0 = بانتظار التفعيل، null = بدون حد)
async function insertCustomer(username, password, phone, days) {
  const name = validUsername(username);
  const passwordHash = await hashPassword(validPassword(password));
  const expires = days === null ? null : nowSec() + Math.max(0, days) * DAY;

  const result = db.prepare(`
    INSERT INTO users (username, password_hash, role, phone, expires_at)
    VALUES (?, ?, 'customer', ?, ?)
    ON CONFLICT(username) DO NOTHING
  `).run(name, passwordHash, cleanPhone(phone), expires);

  if (result.changes === 0) throw new Error('اسم المستخدم مستخدم بالفعل، اختر اسمًا آخر.');
  return Number(result.lastInsertRowid);
}

export async function createCustomer(actorId, username, password, days, phone = '') {
  requireAdmin(actorId);
  return insertCustomer(username, password, phone, days);
}

// تسجيل ذاتي من صفحة التسجيل
export async function registerCustomer(username, password, phone) {
  const trial = Math.max(0, Number(process.env.TRIAL_DAYS || 0));
  return insertCustomer(username, password, phone, trial);
}

export function setCustomerStatus(actorId, customerId, status) {
  requireAdmin(actorId);
  if (status !== 'active' && status !== 'suspended') throw new Error('حالة الحساب غير صحيحة.');
  getCustomer(customerId);
  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, customerId);
}

// إضافة أيام: تبدأ من نهاية الاشتراك الحالي إن كان ساريًا، وإلا من الآن
export function addDays(actorId, customerId, days) {
  requireAdmin(actorId);
  const n = Math.round(Number(days));
  if (!Number.isFinite(n) || n === 0 || Math.abs(n) > 3650) throw new Error('اكتب عدد أيام صحيحًا.');
  const c = getCustomer(customerId);
  const base = c.expires_at && c.expires_at > nowSec() ? c.expires_at : nowSec();
  db.prepare('UPDATE users SET expires_at = ? WHERE id = ?').run(Math.max(nowSec(), base + n * DAY), customerId);
}

// تحديد تاريخ انتهاء معين (نهاية ذلك اليوم بتوقيت مكة/صنعاء +3)
export function setExpiryDate(actorId, customerId, dateStr) {
  requireAdmin(actorId);
  getCustomer(customerId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr))) throw new Error('اختر تاريخًا صحيحًا.');
  const ts = Math.floor(Date.parse(`${dateStr}T23:59:59+03:00`) / 1000);
  if (!Number.isFinite(ts)) throw new Error('اختر تاريخًا صحيحًا.');
  db.prepare('UPDATE users SET expires_at = ? WHERE id = ?').run(ts, customerId);
}

export function setUnlimited(actorId, customerId) {
  requireAdmin(actorId);
  getCustomer(customerId);
  db.prepare('UPDATE users SET expires_at = NULL WHERE id = ?').run(customerId);
}

export function endSubscriptionNow(actorId, customerId) {
  requireAdmin(actorId);
  getCustomer(customerId);
  db.prepare('UPDATE users SET expires_at = ? WHERE id = ?').run(nowSec(), customerId);
}

export function setNote(actorId, customerId, note, phone) {
  requireAdmin(actorId);
  getCustomer(customerId);
  db.prepare('UPDATE users SET note = ?, phone = ? WHERE id = ?')
    .run(String(note || '').slice(0, 300), cleanPhone(phone), customerId);
}

export async function resetPassword(actorId, customerId, password) {
  requireAdmin(actorId);
  getCustomer(customerId);
  const hash = await hashPassword(validPassword(password));
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, customerId);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(customerId);
}

export function deleteCustomer(actorId, customerId) {
  requireAdmin(actorId);
  getCustomer(customerId);
  db.prepare("DELETE FROM users WHERE id = ? AND role = 'customer'").run(customerId);
}

// العميل يغيّر كلمة مروره
export async function changeOwnPassword(userId, current, next) {
  const u = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId);
  if (!u || !(await verifyPassword(String(current || ''), u.password_hash))) {
    throw new Error('كلمة المرور الحالية غير صحيحة.');
  }
  const hash = await hashPassword(validPassword(next));
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, userId);
}

export function getAccount(userId) {
  return db.prepare(`
    SELECT id, username, role, status, created_at, expires_at, phone
    FROM users WHERE id = ?
  `).get(userId);
}

export function getStats() {
  const now = nowSec();
  return db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'active' AND (expires_at IS NULL OR expires_at > ?) THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN status = 'active' AND expires_at IS NOT NULL AND expires_at <= ? THEN 1 ELSE 0 END) AS expired,
      SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspended,
      SUM(CASE WHEN status = 'active' AND expires_at > ? AND expires_at <= ? THEN 1 ELSE 0 END) AS ending_soon
    FROM users WHERE role = 'customer'
  `).get(now, now, now, now + 3 * DAY);
}
