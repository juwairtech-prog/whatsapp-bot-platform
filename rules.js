// التخصيصات: لكل تصنيف أو رقم محادثة طريقة رد وذكاء ومرجع خاص
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { db, dataRoot } from './db.js';
import { PROVIDERS, SPEEDS } from './ai-providers.js';

export const REPLY_STYLES = {
  answer: 'الإجابة فقط (بدون تعليل)',
  brief: 'الإجابة + تعليل مختصر',
  detailed: 'شرح الحل خطوة بخطوة',
};

export const PLATFORM_KEY_ID = 0; // يعني: مفتاح المنصة (مفتاح المدير)
export const platformKeyAllowed = () => !!process.env.GEMINI_API_KEY && process.env.ALLOW_PLATFORM_KEY !== '0';

const refsDir = join(dataRoot, 'references');
export const MAX_PDF_BYTES = 15 * 1024 * 1024;

export function listRules(userId) {
  return db.prepare(`
    SELECT r.*, k.label AS key_label, k.provider AS key_provider
    FROM rules r LEFT JOIN ai_keys k ON k.id = r.key_id
    WHERE r.user_id = ? ORDER BY r.target_type = 'label', r.id
  `).all(userId);
}

export function getRule(userId, ruleId) {
  return db.prepare('SELECT * FROM rules WHERE id = ? AND user_id = ?').get(ruleId, userId) || null;
}

function clampInt(v, min, max, def) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}

function cleanNumbers(text) {
  const nums = String(text || '')
    .split(/[,،;\n]+/)
    .map((n) => n.replace(/\D/g, '').replace(/^00/, ''))
    .filter((n) => n.length >= 7 && n.length <= 15);
  return [...new Set(nums)].join(',');
}

function validate(userId, input) {
  const name = String(input.name || '').trim().slice(0, 60);
  if (!name) throw new Error('اكتب اسمًا للتخصيص.');

  const targetType = input.target_type === 'chat' ? 'chat' : 'label';
  const targetValue = targetType === 'chat'
    ? cleanNumbers(input.target_value)
    : String(input.target_value || '').trim().slice(0, 60);
  if (!targetValue) {
    throw new Error(targetType === 'chat'
      ? 'اكتب رقم محادثة واحدًا على الأقل بالصيغة الدولية (مثل 9665xxxxxxxx).'
      : 'اكتب اسم التصنيف كما هو في واتساب للأعمال.');
  }

  let keyId = input.key_id === '' || input.key_id === undefined ? null : Number(input.key_id);
  if (keyId === PLATFORM_KEY_ID) {
    if (!platformKeyAllowed()) throw new Error('مفتاح المنصة غير متاح. أضف مفتاحك الخاص.');
  } else if (keyId !== null) {
    const owns = db.prepare('SELECT 1 FROM ai_keys WHERE id = ? AND user_id = ?').get(keyId, userId);
    if (!owns) throw new Error('اختر مفتاح ذكاء صحيحًا.');
  }
  if (keyId === null) throw new Error('اختر مفتاح الذكاء الذي سيستخدمه هذا التخصيص.');

  const delayMin = clampInt(input.delay_min, 0, 120, 0);
  const delayMax = Math.max(delayMin, clampInt(input.delay_max, 0, 180, delayMin));

  return {
    name,
    target_type: targetType,
    target_value: targetValue,
    key_id: keyId,
    model: String(input.model || '').trim().replace(/[^\w.\-:/]/g, '').slice(0, 80),
    speed: SPEEDS[input.speed] ? input.speed : 'fast',
    reply_style: REPLY_STYLES[input.reply_style] ? input.reply_style : 'brief',
    instructions: String(input.instructions || '').slice(0, 2000),
    reference_text: String(input.reference_text || '').slice(0, 30000),
    delay_min: delayMin,
    delay_max: delayMax,
    quote_reply: input.quote_reply ? 1 : 0,
    answer_text: input.answer_text ? 1 : 0,
    enabled: input.enabled ? 1 : 0,
  };
}

export function saveRule(userId, ruleId, input, pdf) {
  const v = validate(userId, input);

  if (ruleId) {
    if (!getRule(userId, ruleId)) throw new Error('التخصيص غير موجود.');
    db.prepare(`
      UPDATE rules SET name=?, target_type=?, target_value=?, key_id=?, model=?, speed=?, reply_style=?,
        instructions=?, reference_text=?, delay_min=?, delay_max=?, quote_reply=?, answer_text=?, enabled=?
      WHERE id = ? AND user_id = ?
    `).run(v.name, v.target_type, v.target_value, v.key_id, v.model, v.speed, v.reply_style,
      v.instructions, v.reference_text, v.delay_min, v.delay_max, v.quote_reply, v.answer_text, v.enabled,
      ruleId, userId);
  } else {
    const count = db.prepare('SELECT COUNT(*) AS n FROM rules WHERE user_id = ?').get(userId).n;
    if (count >= 50) throw new Error('وصلت للحد الأقصى من التخصيصات (50).');
    const info = db.prepare(`
      INSERT INTO rules (user_id, name, target_type, target_value, key_id, model, speed, reply_style,
        instructions, reference_text, delay_min, delay_max, quote_reply, answer_text, enabled)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, v.name, v.target_type, v.target_value, v.key_id, v.model, v.speed, v.reply_style,
      v.instructions, v.reference_text, v.delay_min, v.delay_max, v.quote_reply, v.answer_text, v.enabled);
    ruleId = Number(info.lastInsertRowid);
  }

  if (pdf?.data?.length) {
    if (pdf.data.length > MAX_PDF_BYTES) throw new Error('ملف المرجع أكبر من 15 ميجا.');
    if (pdf.data.subarray(0, 5).toString() !== '%PDF-') throw new Error('المرجع يجب أن يكون ملف PDF.');
    const dir = join(refsDir, String(userId));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${ruleId}.pdf`), pdf.data);
    invalidateReference(userId, ruleId);
    const name = String(pdf.filename || 'مرجع.pdf').slice(0, 100);
    db.prepare('UPDATE rules SET reference_file = ? WHERE id = ?').run(name, ruleId);
  }

  return ruleId;
}

export function removeReferenceFile(userId, ruleId) {
  rmSync(join(refsDir, String(userId), `${ruleId}.pdf`), { force: true });
  invalidateReference(userId, ruleId);
  db.prepare("UPDATE rules SET reference_file = '' WHERE id = ? AND user_id = ?").run(ruleId, userId);
}

export function deleteRule(userId, ruleId) {
  removeReferenceFile(userId, ruleId);
  db.prepare('DELETE FROM rules WHERE id = ? AND user_id = ?').run(ruleId, userId);
}

export function toggleRule(userId, ruleId) {
  db.prepare('UPDATE rules SET enabled = 1 - enabled WHERE id = ? AND user_id = ?').run(ruleId, userId);
}

// ملف المرجع كـ base64 (مع ذاكرة مؤقتة لتسريع الردود المتتالية)
const pdfCache = new Map();
export function readReferencePdf(userId, ruleId) {
  const file = join(refsDir, String(userId), `${ruleId}.pdf`);
  if (!existsSync(file)) return null;
  const key = `${userId}:${ruleId}`;
  const hit = pdfCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.data;
  const data = readFileSync(file).toString('base64');
  pdfCache.set(key, { data, at: Date.now() });
  if (pdfCache.size > 50) pdfCache.delete(pdfCache.keys().next().value);
  return data;
}

export function invalidateReference(userId, ruleId) {
  pdfCache.delete(`${userId}:${ruleId}`);
}

export function countReply(ruleId) {
  db.prepare('UPDATE rules SET replies = replies + 1 WHERE id = ?').run(ruleId);
}

export function providerOptions() {
  return Object.entries(PROVIDERS).map(([id, p]) => ({ id, ...p }));
}
