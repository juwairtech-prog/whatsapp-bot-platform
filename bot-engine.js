// محرك البوت المشترك: يربط جلسة واتساب لأي عميل بمنطق حل صور الأسئلة عبر Gemini.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as B from '@whiskeysockets/baileys';

const { downloadMediaMessage, normalizeMessageContent } = B;

const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const MODEL = process.env.MODEL || 'gemini-flash-latest';
const THINKING_LEVEL = (process.env.THINKING_LEVEL || 'low').trim();
const FALLBACK_MODELS = (process.env.FALLBACK_MODELS || 'gemini-3.6-flash,gemini-3.5-flash-lite')
  .split(',').map((m) => m.trim()).filter(Boolean);

export const DEFAULT_LABEL = 'اختبار';
const BUSY_REPLY = 'خدمة الذكاء الاصطناعي مزدحمة الآن، أعد إرسال الصورة بعد دقيقة.';
const SYSTEM_PROMPT = process.env.SYSTEM_PROMPT || `أنت مساعد يحل الأسئلة من الصور.
- اقرأ السؤال في الصورة بدقة.
- اختيار من متعدد: اكتب رمز الإجابة الصحيحة ونصها، ثم سطر تعليل قصير.
- صح/خطأ: اكتب (صح) أو (خطأ) مع سطر تعليل.
- سؤال مقالي أو مسألة: أعطِ الحل باختصار وبخطوات واضحة.
- إن كان في الصورة أكثر من سؤال: أجب عن كل سؤال برقمه.
- أجب بلغة السؤال، بدون مقدمات، وبدون تنسيق Markdown.`;

if (!GEMINI_KEY) {
  console.log('⚠️ GEMINI_API_KEY غير مضبوط في لوحة التحكم — البوت لن يستطيع الرد على الصور.');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ===== Gemini مع نماذج احتياطية عند الازدحام =====
async function askModel(model, body) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(90000),
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

export async function solveImage(base64, mimeType, caption, tag = '') {
  if (!GEMINI_KEY) return 'البوت غير مهيأ بعد. أبلغ صاحب الخدمة.';

  const body = {
    system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{
      role: 'user',
      parts: [
        { inline_data: { mime_type: mimeType, data: base64 } },
        { text: caption ? `ملاحظة المرسل: ${caption}\n\nحل السؤال.` : 'حل السؤال.' },
      ],
    }],
  };
  if (THINKING_LEVEL && THINKING_LEVEL !== 'off') {
    body.generationConfig = { thinkingConfig: { thinkingLevel: THINKING_LEVEL } };
  }

  const started = Date.now();
  const models = [MODEL, ...FALLBACK_MODELS.filter((m) => m !== MODEL)];

  for (const model of models) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      let res, data;
      try {
        ({ res, data } = await askModel(model, body));
      } catch (e) {
        console.log(`${tag} Gemini [${model}] محاولة ${attempt}:`, e.cause?.code || e.name);
        await sleep(3000 * attempt);
        continue;
      }

      if (res.ok) {
        const text = (data.candidates?.[0]?.content?.parts || [])
          .filter((p) => p.text && !p.thought)
          .map((p) => p.text)
          .join('\n')
          .trim();
        console.log(`${tag} ⏱️ Gemini [${model}] ${Math.round((Date.now() - started) / 1000)} ثانية`);
        return text || 'لم أستطع قراءة السؤال، أرسل صورة أوضح.';
      }

      const msg = data.error?.message || '';
      console.log(`${tag} ⚠️ Gemini [${model}] (${res.status}):`, msg);

      if (res.status === 400 && body.generationConfig && /think/i.test(msg)) {
        delete body.generationConfig;
        attempt--;
        continue;
      }
      if (res.status === 404) break;
      if (res.status === 429 || res.status >= 500) {
        await sleep(3000 * attempt);
        continue;
      }
      return 'حدث خطأ في خدمة الذكاء الاصطناعي. أبلغ صاحب الخدمة.';
    }
  }
  return BUSY_REPLY;
}

// ===== تخزين التصنيفات لكل عميل داخل مجلد جلسته =====
function loadLabels(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'labels.json'), 'utf8'));
  } catch {
    return { labels: {}, chats: {} };
  }
}

const numOf = (jid = '') => jid.split('@')[0].split(':')[0];

/**
 * يربط منطق البوت بجلسة واتساب.
 * @param sock جلسة Baileys
 * @param opts { dir, tag, getLabelName, onActivity }
 * @returns دالة تعيد ملخص الحالة (عدد المحادثات في التصنيف…)
 */
export function attachBot(sock, { dir, tag, getLabelName, onActivity = () => {} }) {
  const store = loadLabels(dir);
  const save = () => {
    try {
      writeFileSync(join(dir, 'labels.json'), JSON.stringify(store));
    } catch (e) {
      console.error(`${tag} تعذر حفظ التصنيفات:`, e.message);
    }
  };

  const targetIds = () => {
    const name = (getLabelName() || DEFAULT_LABEL).trim();
    return Object.entries(store.labels)
      .filter(([, n]) => (n || '').trim() === name)
      .map(([id]) => id);
  };

  async function isAllowed(key) {
    const jids = [key.remoteJid, key.remoteJidAlt].filter(Boolean);
    try {
      const lm = sock.signalRepository?.lidMapping;
      for (const j of [...jids]) {
        const other = j.endsWith('@lid') ? await lm?.getPNForLID(j) : await lm?.getLIDForPN(j);
        if (other) jids.push(other);
      }
    } catch {}
    const nums = new Set(jids.map(numOf));
    return targetIds().some((id) => (store.chats[id] || []).some((j) => nums.has(numOf(j))));
  }

  sock.ev.on('labels.edit', (l) => {
    if (l.deleted) delete store.labels[l.id];
    else store.labels[l.id] = l.name;
    save();
  });

  sock.ev.on('labels.association', ({ association: a, type }) => {
    if (a.type !== 'label_jid') return;
    const list = new Set(store.chats[a.labelId] || []);
    if (type === 'add') list.add(a.chatId);
    else list.delete(a.chatId);
    store.chats[a.labelId] = [...list];
    save();
  });

  const queues = new Map();
  const enqueue = (id, task) => {
    const next = (queues.get(id) || Promise.resolve())
      .then(task)
      .catch((e) => console.error(`${tag} خطأ:`, e.message))
      .finally(() => {
        if (queues.get(id) === next) queues.delete(id);
      });
    queues.set(id, next);
  };

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const msg of messages) {
      try {
        const jid = msg.key.remoteJid;
        if (!jid || msg.key.fromMe || jid.endsWith('@g.us') || jid === 'status@broadcast') continue;

        const content = normalizeMessageContent(msg.message);
        const img = content?.imageMessage ||
          (content?.documentMessage?.mimetype?.startsWith('image/') ? content.documentMessage : null);
        if (!img) continue;
        if (!(await isAllowed(msg.key))) continue;

        enqueue(jid, async () => {
          console.log(`${tag} 📩 صورة سؤال`);
          await sock.sendPresenceUpdate('composing', jid).catch(() => {});
          const buffer = await downloadMediaMessage(msg, 'buffer', {}, {
            reuploadRequest: sock.updateMediaMessage,
          });
          const answer = await solveImage(buffer.toString('base64'), img.mimetype || 'image/jpeg', img.caption, tag);
          await sock.sendMessage(jid, { text: answer || BUSY_REPLY }, { quoted: msg });
          await sock.sendPresenceUpdate('paused', jid).catch(() => {});
          onActivity();
          console.log(`${tag} ✅ تم الرد`);
        });
      } catch (e) {
        console.error(`${tag} خطأ:`, e.message);
      }
    }
  });

  return () => {
    const ids = targetIds();
    return {
      labelFound: ids.length > 0,
      chats: ids.reduce((s, id) => s + (store.chats[id]?.length || 0), 0),
      labels: Object.values(store.labels),
    };
  };
}
