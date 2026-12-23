import 'dotenv/config';
import * as B from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import fs from 'fs';
import readline from 'readline';

const makeWASocket = B.makeWASocket || B.default;

// ===== تنظيف ملفات الجلسة غير المفيدة (مفاتيح المجموعات والحالات) حتى لا يمتلئ القرص =====
function pruneAuth() {
  const junk = /^(sender-key(-memory)?-.*(@g\.us|@broadcast|@newsletter)|message-secret-)/;
  let removed = 0;
  try {
    for (const name of fs.readdirSync('./auth')) {
      if (junk.test(name) || name.endsWith('.tmp') || (name.endsWith('.bak') && !name.startsWith('creds'))) {
        fs.rmSync(`./auth/${name}`, { force: true });
        removed++;
      }
    }
    const left = fs.readdirSync('./auth').length;
    console.log(`🧹 تنظيف الجلسة: حُذف ${removed} ملفًا، المتبقي ${left}`);
  } catch {}
}
pruneAuth();
setInterval(pruneAuth, 6 * 60 * 60 * 1000).unref();

// ===== الجلسة في ملف SQLite واحد بدل عشرات الآلاف من الملفات (توفّر مساحة القرص) =====
async function openAuth(dir) {
  const dbPath = `${dir}/auth.sqlite`;
  const keep = new Set(['auth.sqlite', 'auth.sqlite-wal', 'auth.sqlite-shm', 'labels.json']);
  if (!fs.existsSync(dbPath) && fs.existsSync(`${dir}/creds.json`)) {
    let sqlite;
    try {
      const t = Date.now();
      const old = await B.useMultiFileAuthState(dir);
      sqlite = await B.useSqliteAuthState({ dbPath, driver: 'node:sqlite' });
      const r = await B.migrateAuthState({ from: old.state, to: sqlite.state, verify: true, batchSize: 500 });
      await sqlite.saveCreds();
      if (!r.verified) throw new Error(r.warnings.slice(0, 3).join(' | '));
      let n = 0;
      for (const name of fs.readdirSync(dir)) {
        if (keep.has(name) || !/\.(json|bak|tmp)$/.test(name)) continue;
        fs.rmSync(`${dir}/${name}`, { force: true });
        n++;
      }
      console.log(`📦 نُقلت الجلسة إلى SQLite في ${Math.round((Date.now() - t) / 1000)}ث وحُذف ${n} ملفًا قديمًا`);
      return sqlite;
    } catch (e) {
      console.error('تعذر نقل الجلسة إلى SQLite — سأكمل بالملفات:', e.message);
      try { sqlite?.close(); } catch {}
      for (const f of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) fs.rmSync(f, { force: true });
      return B.useMultiFileAuthState(dir);
    }
  }
  fs.mkdirSync(dir, { recursive: true });
  return B.useSqliteAuthState({ dbPath, driver: 'node:sqlite' });
}

let authStore;
const {
  useMultiFileAuthState,
  DisconnectReason,
  downloadMediaMessage,
  normalizeMessageContent,
  fetchLatestBaileysVersion,
  Browsers,
} = B;

// ===== الإعدادات =====
const GEMINI_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.MODEL || 'gemini-flash-latest';
// مستوى التفكير: low أسرع بكثير وكافٍ لأسئلة الاختبارات (القيم: minimal, low, medium, high)
const THINKING_LEVEL = (process.env.THINKING_LEVEL || 'low').trim();
const LABEL_NAME = (process.env.LABEL_NAME || 'اختبار').trim();
const EXTRA_NUMBERS = (process.env.EXTRA_NUMBERS || '')
  .split(',')
  .map((n) => n.replace(/\D/g, ''))
  .filter(Boolean);

const SYSTEM_PROMPT = process.env.SYSTEM_PROMPT || `أنت مساعد يحل الأسئلة من الصور.
- اقرأ السؤال في الصورة بدقة.
- اختيار من متعدد: اكتب رمز الإجابة الصحيحة ونصها، ثم سطر تعليل قصير.
- صح/خطأ: اكتب (صح) أو (خطأ) مع سطر تعليل.
- سؤال مقالي أو مسألة: أعطِ الحل باختصار وبخطوات واضحة.
- إن كان في الصورة أكثر من سؤال: أجب عن كل سؤال برقمه.
- أجب بلغة السؤال، بدون مقدمات، وبدون تنسيق Markdown.`;

if (!GEMINI_KEY) {
  console.log('❌ ضع GEMINI_API_KEY في ملف .env');
  process.exit(1);
}

// ===== حفظ التصنيفات داخل مجلد جلسة واتساب =====
const STORE = './auth/labels.json';
let store = { labels: {}, chats: {} };

try {
  store = JSON.parse(fs.readFileSync(STORE, 'utf8'));
} catch {}

const save = () => fs.writeFileSync(STORE, JSON.stringify(store, null, 2));

const targetLabelIds = () =>
  Object.entries(store.labels)
    .filter(([, name]) => name.trim() === LABEL_NAME)
    .map(([id]) => id);

const numOf = (jid = '') => jid.split('@')[0].split(':')[0];

async function isAllowed(sock, key) {
  const jids = [key.remoteJid, key.remoteJidAlt].filter(Boolean);

  // ربط معرّف LID برقم الجوال والعكس
  try {
    const lm = sock.signalRepository?.lidMapping;
    for (const j of [...jids]) {
      if (j.endsWith('@lid')) {
        const pn = await lm?.getPNForLID(j);
        if (pn) jids.push(pn);
      } else {
        const lid = await lm?.getLIDForPN(j);
        if (lid) jids.push(lid);
      }
    }
  } catch {}

  const nums = new Set(jids.map(numOf));
  if (EXTRA_NUMBERS.some((n) => nums.has(n))) return true;

  for (const id of targetLabelIds()) {
    if ((store.chats[id] || []).some((j) => nums.has(numOf(j)))) {
      return true;
    }
  }

  return false;
}

// ===== Gemini =====
// نماذج احتياطية تُجرَّب بالترتيب إذا كان النموذج الأساسي مزدحمًا (خطأ 503)
const FALLBACK_MODELS = (process.env.FALLBACK_MODELS || 'gemini-3.6-flash,gemini-3.5-flash-lite')
  .split(',').map((m) => m.trim()).filter(Boolean);
const BUSY_REPLY = 'خدمة الذكاء الاصطناعي مزدحمة الآن، أعد إرسال الصورة بعد دقيقة.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

async function solveImage(base64, mimeType, caption) {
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
        console.log(`Gemini [${model}] محاولة ${attempt}:`, e.cause?.code || e.name, e.message);
        await sleep(3000 * attempt);
        continue;
      }

      if (res.ok) {
        const text = (data.candidates?.[0]?.content?.parts || [])
          .filter((p) => p.text && !p.thought)
          .map((p) => p.text)
          .join('\n')
          .trim();
        console.log(`⏱️ Gemini [${model}] استغرق ${Math.round((Date.now() - started) / 1000)} ثانية`);
        if (text) return text;
        console.log(`⚠️ Gemini [${model}] أعاد ردًا فارغًا (${data.candidates?.[0]?.finishReason || 'بدون سبب'})`);
        return 'لم أستطع قراءة السؤال، أرسل صورة أوضح.';
      }

      const msg = data.error?.message || '';
      console.log(`⚠️ Gemini [${model}] (${res.status}):`, msg);

      // إن رفض النموذج إعداد مستوى التفكير نعيد الطلب بدونه
      if (res.status === 400 && body.generationConfig && /think/i.test(msg)) {
        console.log('ℹ️ النموذج لا يدعم مستوى التفكير — سأكمل بدونه');
        delete body.generationConfig;
        attempt--;
        continue;
      }

      // 404 = النموذج غير موجود → جرّب التالي فورًا
      if (res.status === 404) break;

      // ازدحام أو خطأ مؤقت → انتظر قليلًا ثم أعد المحاولة، وبعدها انتقل للنموذج التالي
      if (res.status === 429 || res.status >= 500) {
        await sleep(3000 * attempt);
        continue;
      }

      // أخطاء أخرى (مفتاح خاطئ مثلًا) لن تُحل بنموذج آخر
      return 'حدث خطأ في خدمة الذكاء الاصطناعي. أبلغ صاحب البوت.';
    }
    console.log(`↪️ الانتقال من ${model} إلى نموذج احتياطي`);
  }

  return BUSY_REPLY;
}

// ===== طابور لكل محادثة =====
const queues = new Map();

const enqueue = (id, task) => {
  const next = (queues.get(id) || Promise.resolve())
    .then(task)
    .catch((e) => console.error('خطأ:', e.message));

  queues.set(id, next);
};

const ask = (q) => new Promise((r) => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  rl.question(q, (a) => {
    rl.close();
    r(a.trim());
  });
});

// ===== تشغيل البوت وربط واتساب =====
let PHONE = (process.env.PHONE_NUMBER || '').replace(/\D/g, '');
let USE_QR = false;
let pairingAsked = false;
let pairingFails = 0;
let lastCodeAt = 0;          // وقت آخر كود ربط (لا نطلب جديدًا قبل 3 دقائق حتى لا يُلغى الكود الذي تدخله)
let pausedUntil = 0;         // إيقاف مؤقت عند تقييد واتساب لطلبات الربط
const RATE_LIMIT_WAIT = 60 * 60 * 1000; // ساعة

function pauseForRateLimit() {
  pausedUntil = Date.now() + RATE_LIMIT_WAIT;
  console.log('⛔ واتساب قيّد طلبات الربط مؤقتًا. سأنتظر ساعة ثم أحاول تلقائيًا — لا تُعِد التشغيل خلالها.');
}

process.on('unhandledRejection', (e) => console.error('خطأ:', e?.message || e));

async function start() {
  authStore ||= await openAuth('./auth');
  const { state, saveCreds } = authStore;

  if (!state.creds.registered && !PHONE && !USE_QR && !pairingAsked) {
    pairingAsked = true;
    const mode = await ask('طريقة الربط: 1 = كود بالرقم ، 2 = QR  ← ');

    if (mode === '2') {
      USE_QR = true;
    } else {
      PHONE = (await ask('رقم واتساب الأعمال بالصيغة الدولية (مثل 9665xxxxxxxx): '))
        .replace(/\D/g, '');
    }
  }

  let codeRequested = false;
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.macOS('Chrome'),
    syncFullHistory: false,
    // نتجاهل المجموعات والحالات والقنوات: البوت لا يرد عليها، وتخزين مفاتيحها يملأ القرص
    shouldIgnoreJid: (jid) => !!(B.isJidGroup(jid) || B.isJidBroadcast(jid) || B.isJidNewsletter(jid) || B.isJidStatusBroadcast(jid)),
    shouldSyncHistoryMessage: () => false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && USE_QR) qrcode.generate(qr, { small: true });

    if (
      qr &&
      !USE_QR &&
      PHONE &&
      !codeRequested &&
      Date.now() > pausedUntil &&
      Date.now() - lastCodeAt > 180000 &&
      pairingFails < 3 &&
      !sock.authState.creds.registered
    ) {
      codeRequested = true;

      try {
        const code = await sock.requestPairingCode(PHONE);
        lastCodeAt = Date.now();
        const pretty = code?.match(/.{1,4}/g)?.join('-') || code;

        console.log(`\n🔑 كود الربط: ${pretty}\nواتساب للأعمال ← الأجهزة المرتبطة ← ربط جهاز ← الربط برقم الهاتف بدلاً من ذلك\n(الكود صالح دقيقة تقريبًا — إن انتهى سيظهر كود جديد)\n`);
      } catch (e) {
        if (e?.output?.statusCode === 429 || /rate-overlimit/i.test(e?.message)) {
          pauseForRateLimit();
          return;
        }

        codeRequested = false;
        pairingFails++;
        console.log(`⚠️ تعذر طلب الكود (${e?.message}) — محاولة ${pairingFails} من 3`);

        if (pairingFails >= 3) {
          console.log('❌ توقفت المحاولات. أرسل صورة الشاشة للمساعد.');
        }
      }
    }

    if (connection === 'connecting') {
      console.log('⏳ جارٍ الاتصال بواتساب...');
    }

    if (connection === 'open') {
      console.log('✅ البوت يعمل');
      console.log(targetLabelIds().length
        ? `🏷️ التصنيف «${LABEL_NAME}» فيه ${targetLabelIds().reduce((s, id) => s + (store.chats[id]?.length || 0), 0)} محادثة`
        : `⏳ بانتظار وصول التصنيفات من واتساب... (الموجود: ${Object.values(store.labels).join('، ') || 'لا شيء بعد'})`);
    }

    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;

      if (code === 429 || /rate-overlimit/i.test(lastDisconnect?.error?.message)) {
        pauseForRateLimit();
        setTimeout(start, Math.max(pausedUntil - Date.now(), 0) + 1000);
        return;
      }

      if (code === DisconnectReason.loggedOut) {
        // فُصل الجهاز من واتساب: نحذف بيانات الجلسة القديمة (مع إبقاء التصنيفات) ونبدأ ربطًا جديدًا
        console.log('❌ تم فصل البوت من واتساب. سيظهر كود ربط جديد في السجلات خلال ثوانٍ.');
        try { authStore?.close?.(); } catch {}
        authStore = null;
        try {
          for (const f of fs.readdirSync('./auth')) {
            if (f !== 'labels.json') fs.rmSync(`./auth/${f}`, { recursive: true, force: true });
          }
        } catch (err) {
          console.error('تعذر تنظيف مجلد الجلسة:', err.message);
        }
        pairingFails = 0;
        lastCodeAt = 0;
        setTimeout(start, 5000);
      } else {
        console.log('🔄 إعادة الاتصال...');
        setTimeout(start, 3000);
      }
    }
  });

  // ===== تحديثات التصنيفات =====
  sock.ev.on('labels.edit', (l) => {
    if (l.deleted) {
      delete store.labels[l.id];
    } else {
      store.labels[l.id] = l.name;
    }

    save();

    if (l.name?.trim() === LABEL_NAME) {
      console.log(`🏷️ تم التعرف على التصنيف «${LABEL_NAME}»`);
    }
  });

  sock.ev.on('labels.association', ({ association: a, type }) => {
    if (a.type !== 'label_jid') return;

    const list = new Set(store.chats[a.labelId] || []);

    if (type === 'add') {
      list.add(a.chatId);
    } else {
      list.delete(a.chatId);
    }

    store.chats[a.labelId] = [...list];
    save();

    if (targetLabelIds().includes(a.labelId)) {
      console.log(`${type === 'add' ? '➕ أضيف' : '➖ أزيل'}: ${numOf(a.chatId)}`);
    }
  });

  // ===== استقبال الصور والرد عليها =====
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const msg of messages) {
      try {
        const jid = msg.key.remoteJid;

        if (!jid || msg.key.fromMe || jid.endsWith('@g.us') || jid === 'status@broadcast') {
          continue;
        }

        const content = normalizeMessageContent(msg.message);
        const img = content?.imageMessage ||
          (content?.documentMessage?.mimetype?.startsWith('image/')
            ? content.documentMessage
            : null);

        if (!img) continue;
        if (!(await isAllowed(sock, msg.key))) continue;

        enqueue(jid, async () => {
          console.log(`📩 صورة من ${msg.pushName || numOf(jid)}`);
          await sock.sendPresenceUpdate('composing', jid);

          console.log('1 - بدء تنزيل الصورة');
          const buffer = await downloadMediaMessage(msg, 'buffer', {}, {
            reuploadRequest: sock.updateMediaMessage,
          });

          console.log('2 - تم تنزيل الصورة، جارٍ سؤال Gemini');
          const answer = await solveImage(
            buffer.toString('base64'),
            img.mimetype || 'image/jpeg',
            img.caption,
          );

          console.log('3 - انتهى طلب Gemini');
          await sock.sendMessage(
            jid,
            { text: answer || BUSY_REPLY },
            { quoted: msg },
          );

          await sock.sendPresenceUpdate('paused', jid);
          console.log('✅ تم الرد');
        });
      } catch (e) {
        console.error('خطأ:', e.message);
      }
    }
  });
}

start();
