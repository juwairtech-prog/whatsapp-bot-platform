// تشفير مفاتيح الذكاء الاصطناعي قبل حفظها (AES-256-GCM).
// مفتاح التشفير من المتغير APP_SECRET، وإن لم يوجد يُنشأ تلقائيًا ويُحفظ في مجلد البيانات.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataRoot } from './db.js';

function loadMasterKey() {
  const fromEnv = process.env.APP_SECRET || '';
  if (fromEnv.length >= 16) return createHash('sha256').update(fromEnv).digest();

  const file = join(dataRoot, 'dashboard', 'secret.key');
  if (!existsSync(file)) {
    writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
  }
  return Buffer.from(readFileSync(file, 'utf8').trim(), 'hex');
}

const masterKey = loadMasterKey();

export function encrypt(text) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', masterKey, iv);
  const data = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${data.toString('base64')}`;
}

export function decrypt(payload) {
  const [v, iv, tag, data] = String(payload).split(':');
  if (v !== 'v1') throw new Error('صيغة تشفير غير معروفة');
  const decipher = createDecipheriv('aes-256-gcm', masterKey, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}
