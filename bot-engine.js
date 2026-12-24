// محرك «بوت حڪيم»: يربط جلسة واتساب للعميل بتخصيصاته ويرد على الأسئلة
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as B from '@whiskeysockets/baileys';
import { askAI } from './ai-providers.js';
import { getKeySecret } from './ai-keys.js';
import { countReply, listRules, PLATFORM_KEY_ID, platformKeyAllowed, readReferencePdf } from './rules.js';

const { downloadMediaMessage, normalizeMessageContent } = B;

const BASE_PROMPT = `أنت «حكيم»، خبير يحل أسئلة الطلاب المرسلة كصور أو نصوص.
- اقرأ السؤال وكل الخيارات بدقة تامة، وفكّر جيدًا داخليًا قبل الإجابة، لكن لا تكتب تفكيرك.
- إن كان في الصورة أكثر من سؤال: أجب عن كل سؤال برقمه في سطر مستقل.
- أجب بلغة السؤال، بلا مقدمات ولا ترحيب ولا خاتمة، وبلا تنسيق Markdown (لا نجوم ولا #).
- الإيجاز إلزامي: لا تكرر نص السؤال ولا الخيارات الخاطئة.`;

// «مسودة مخفية»: النموذج يحل السؤال خطوة بخطوة داخل وسم <حل>…</حل> ثم يكتب الرد القصير،
// ونحذف المسودة قبل الإرسال. هكذا يصل للطالب رد قصير بدقة الشرح المفصّل.
const SCRATCH = `- قبل الرد: حل السؤال خطوة بخطوة داخل الوسم <حل> ... </حل> (تتبّع الكود سطرًا سطرًا وقيم المتغيرات، أو أجرِ الحساب كاملًا، أو استبعد الخيارات). هذا الجزء لن يراه الطالب.
- بعد إغلاق </حل> اكتب الرد النهائي فقط بالشكل المطلوب أدناه، ويجب أن يطابق نتيجة حلّك.`;

const STYLE_PROMPTS = {
  answer: `${SCRATCH}
- اكتب الإجابة النهائية فقط، بلا أي تعليل.
- اختيار من متعدد: رمز الخيار الصحيح ونصه في سطر واحد. صح/خطأ: (صح) أو (خطأ) فقط.
- مسألة: الناتج النهائي فقط.`,
  brief: `${SCRATCH}
- الإجابة في السطر الأول، ثم تعليل في سطر واحد قصير (لا يتجاوز 15 كلمة).
- مسألة: أهم خطوتين أو ثلاث بإيجاز شديد ثم الناتج.`,
  detailed: `- اشرح الحل بخطوات مرقمة قصيرة وواضحة (لا تزيد عن 6 خطوات)، ثم «الإجابة النهائية:» في سطر مستقل.`,
};

// الحد الأقصى لطول الرد (كلمات تقريبية → tokens)
// يشمل مساحة المسودة المخفية
export const STYLE_TOKENS = { answer: 1500, brief: 1700, detailed: 1200 };

// تنظيف الرد: إزالة رموز التنسيق والأسطر الفارغة الزائدة
export function tidy(text) {
  let t = String(text || '');
  // حذف المسودة المخفية (وإن انقطعت قبل الإغلاق نأخذ ما بعد آخر إغلاق فقط)
  if (/<\/?حل>/.test(t)) {
    const end = t.lastIndexOf('</حل>');
    t = end !== -1 ? t.slice(end + 5) : t.replace(/<حل>[\s\S]*$/, '');
  }
  return t
    .replace(/\*\*|__|`{1,3}|^#+\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const MESSAGES = {
  busy: 'خدمة الذكاء الاصطناعي مزدحمة الآن، أعد إرسال السؤال بعد دقيقة.',
  failed: 'تعذر حل السؤال الآن، حاول بعد قليل.',
  unreadable: 'لم أستطع قراءة السؤال، أرسل صورة أوضح.',
};

const ERROR_NOTES = {
  auth: 'مفتاح الذكاء مرفوض — تحقق منه في صفحة «مفاتيح الذكاء».',
  quota: 'رصيد مفتاح الذكاء انتهى أو تجاوز الحد — اشحن الرصيد أو استخدم مفتاحًا آخر.',
  bad_model: 'اسم النموذج غير صحيح — اتركه فارغًا ليختار البوت تلقائيًا.',
  busy: 'مزود الذكاء كان مزدحمًا.',
  other: 'خطأ من مزود الذكاء.',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const numOf = (jid = '') => jid.split('@')[0].split(':')[0];

export function buildSystem(rule) {
  let system = `${BASE_PROMPT}\n${STYLE_PROMPTS[rule.reply_style] || STYLE_PROMPTS.brief}`;
  if (rule.instructions.trim()) system += `\n\nتعليمات إضافية من صاحب الخدمة (التزم بها):\n${rule.instructions.trim()}`;
  if (rule.reference_text.trim()) {
    system += `\n\nاعتمد على المرجع التالي في الإجابة متى كان السؤال منه:\n<المرجع>\n${rule.reference_text.trim()}\n</المرجع>`;
  }
  if (rule.reference_file) system += '\n\nمرفق مع السؤال ملف PDF هو مرجع المقرر؛ اعتمد عليه في الإجابة متى كان السؤال منه.';
  return system;
}

export function resolveKey(userId, rule) {
  if (rule.key_id === PLATFORM_KEY_ID) {
    return platformKeyAllowed() ? { provider: 'gemini', key: process.env.GEMINI_API_KEY } : null;
  }
  return rule.key_id ? getKeySecret(userId, rule.key_id) : null;
}

function loadLabels(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'labels.json'), 'utf8'));
  } catch {
    return { labels: {}, chats: {} };
  }
}

/**
 * يربط منطق البوت بجلسة واتساب.
 * opts: { userId, dir, tag, isActive(), onEvent(type, info) }
 */
export function attachBot(sock, { userId, dir, tag, isActive, onEvent = () => {} }) {
  const store = loadLabels(dir);
  const save = () => {
    try {
      writeFileSync(join(dir, 'labels.json'), JSON.stringify(store));
    } catch (e) {
      console.error(`${tag} تعذر حفظ التصنيفات:`, e.message);
    }
  };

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

  async function numbersOf(key) {
    const jids = [key.remoteJid, key.remoteJidAlt].filter(Boolean);
    try {
      const lm = sock.signalRepository?.lidMapping;
      for (const j of [...jids]) {
        const other = j.endsWith('@lid') ? await lm?.getPNForLID(j) : await lm?.getLIDForPN(j);
        if (other) jids.push(other);
      }
    } catch {}
    return new Set(jids.map(numOf));
  }

  function chatLabels(nums) {
    const names = new Set();
    for (const [id, chats] of Object.entries(store.chats)) {
      if ((chats || []).some((j) => nums.has(numOf(j))) && store.labels[id]) {
        names.add(store.labels[id].trim());
      }
    }
    return names;
  }

  // تخصيص الرقم المحدد أولًا، ثم تخصيص التصنيف
  function findRule(nums) {
    const rules = listRules(userId).filter((r) => r.enabled);
    const byChat = rules.find((r) => r.target_type === 'chat'
      && r.target_value.split(',').some((n) => nums.has(n)));
    if (byChat) return byChat;
    const labels = chatLabels(nums);
    return rules.find((r) => r.target_type === 'label' && labels.has(r.target_value.trim())) || null;
  }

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
    if (type !== 'notify' || !isActive()) return;

    for (const msg of messages) {
      try {
        const jid = msg.key.remoteJid;
        if (!jid || msg.key.fromMe || jid.endsWith('@g.us') || jid.endsWith('@newsletter') || jid === 'status@broadcast') continue;

        const content = normalizeMessageContent(msg.message);
        const img = content?.imageMessage
          || (content?.documentMessage?.mimetype?.startsWith('image/') ? content.documentMessage : null);
        const text = (content?.conversation || content?.extendedTextMessage?.text || '').trim();
        if (!img && !text) continue;

        const nums = await numbersOf(msg.key);
        const rule = findRule(nums);
        if (!rule) continue;
        if (!img && (!rule.answer_text || text.length < 3)) continue;

        enqueue(jid, () => handle(msg, jid, rule, img, text));
      } catch (e) {
        console.error(`${tag} خطأ:`, e.message);
      }
    }
  });

  async function handle(msg, jid, rule, img, text) {
    const started = Date.now();
    sock.sendPresenceUpdate('composing', jid).catch(() => {});

    const creds = resolveKey(userId, rule);
    let reply;

    if (!creds) {
      onEvent('error', { rule: rule.name, note: 'التخصيص بدون مفتاح ذكاء صالح.' });
      reply = MESSAGES.failed;
    } else {
      try {
        let image = null;
        const t0 = Date.now();
        if (img) {
          const buffer = await downloadMediaMessage(msg, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage });
          image = { base64: buffer.toString('base64'), mime: img.mimetype || 'image/jpeg' };
        }
        const caption = img?.caption?.trim();
        const prompt = image
          ? (caption ? `ملاحظة المرسل: ${caption}\n\nحل السؤال الموجود في الصورة.` : 'حل السؤال الموجود في الصورة.')
          : `السؤال:\n${text}`;

        const result = await askAI({
          provider: creds.provider,
          key: creds.key,
          model: rule.model,
          speed: rule.speed,
          system: buildSystem(rule),
          prompt,
          image: image || undefined,
          reference: rule.reference_file ? { pdf: readReferencePdf(userId, rule.id) } : null,
          maxTokens: STYLE_TOKENS[rule.reply_style] || 300,
        });

        reply = tidy(result.text) || MESSAGES.unreadable;
        console.log(`${tag} ⏱️ ${result.model} ذكاء ${(result.ms / 1000).toFixed(1)}ث · إجمالي ${((Date.now() - t0) / 1000).toFixed(1)}ث`);
        countReply(rule.id);
        onEvent('reply', { rule: rule.name, model: result.model, ms: Date.now() - t0 });
      } catch (e) {
        const kind = e.kind || 'other';
        console.log(`${tag} ⚠️ ${kind}: ${String(e.message).slice(0, 200)}`);
        onEvent('error', { rule: rule.name, note: ERROR_NOTES[kind] || ERROR_NOTES.other });
        reply = kind === 'busy' ? MESSAGES.busy : MESSAGES.failed;
      }
    }

    // تأخير الرد حسب التخصيص (يُحسب منه وقت الحل نفسه)
    const delay = (rule.delay_min + Math.random() * (rule.delay_max - rule.delay_min)) * 1000;
    const wait = delay - (Date.now() - started);
    if (wait > 0) {
      sock.sendPresenceUpdate('composing', jid).catch(() => {});
      await sleep(wait);
    }

    await sock.sendMessage(jid, { text: reply }, rule.quote_reply ? { quoted: msg } : {});
    sock.sendPresenceUpdate('paused', jid).catch(() => {});
  }

  // ملخص للوحة التحكم
  return () => ({
    labels: Object.values(store.labels).filter(Boolean),
    labelCounts: Object.fromEntries(
      Object.entries(store.labels).map(([id, name]) => [name, store.chats[id]?.length || 0]),
    ),
  });
}
