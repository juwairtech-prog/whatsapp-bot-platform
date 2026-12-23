// إدارة مفاتيح الذكاء الاصطناعي لكل عميل (مشفّرة)
import { db } from './db.js';
import { decrypt, encrypt } from './crypto-box.js';
import { PROVIDERS, testKey } from './ai-providers.js';

export function listKeys(userId) {
  return db.prepare(`
    SELECT id, provider, label, hint, status, created_at,
      (SELECT COUNT(*) FROM rules r WHERE r.key_id = ai_keys.id) AS used_by
    FROM ai_keys WHERE user_id = ? ORDER BY id
  `).all(userId);
}

export async function addKey(userId, provider, label, secret) {
  if (!PROVIDERS[provider]) throw new Error('اختر مزود الذكاء.');
  const key = String(secret || '').trim();
  if (key.length < 20 || key.length > 400 || /\s/.test(key)) throw new Error('الصق المفتاح كاملًا كما هو.');
  const count = db.prepare('SELECT COUNT(*) AS n FROM ai_keys WHERE user_id = ?').get(userId).n;
  if (count >= 20) throw new Error('وصلت للحد الأقصى من المفاتيح (20).');

  const name = String(label || '').trim().slice(0, 40) || PROVIDERS[provider].name;
  const result = await testKey(provider, key);
  const info = db.prepare(`
    INSERT INTO ai_keys (user_id, provider, label, secret, hint, status)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userId, provider, name, encrypt(key), `…${key.slice(-4)}`, result.ok ? 'ok' : result.ok === null ? 'unknown' : 'error');

  return { id: Number(info.lastInsertRowid), ...result };
}

export async function retestKey(userId, keyId) {
  const row = db.prepare('SELECT * FROM ai_keys WHERE id = ? AND user_id = ?').get(keyId, userId);
  if (!row) throw new Error('المفتاح غير موجود.');
  const result = await testKey(row.provider, decrypt(row.secret));
  db.prepare('UPDATE ai_keys SET status = ? WHERE id = ?').run(result.ok ? 'ok' : result.ok === null ? 'unknown' : 'error', keyId);
  return result;
}

export function deleteKey(userId, keyId) {
  db.prepare('UPDATE rules SET key_id = NULL WHERE key_id = ? AND user_id = ?').run(keyId, userId);
  db.prepare('DELETE FROM ai_keys WHERE id = ? AND user_id = ?').run(keyId, userId);
}

// للاستخدام الداخلي في البوت فقط
export function getKeySecret(userId, keyId) {
  const row = db.prepare('SELECT provider, secret FROM ai_keys WHERE id = ? AND user_id = ?').get(keyId, userId);
  if (!row) return null;
  try {
    return { provider: row.provider, key: decrypt(row.secret) };
  } catch {
    return null;
  }
}
