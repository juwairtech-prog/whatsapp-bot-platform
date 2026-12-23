import { mkdir, readFile, rm } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as B from '@whiskeysockets/baileys';
import pino from 'pino';
import { db, subscriptionActive } from './db.js';
import { attachBot } from './bot-engine.js';
import { isRegisteredDir, markRegistered, openAuthState } from './auth-store.js';

const makeSocket = B.makeWASocket || B.default;
const logger = pino({ level: 'silent' });
const sessionsDir = resolve(process.env.DATA_DIR || './auth', 'whatsapp');
const links = new Map();

// نجلب إصدار واتساب مرة واحدة فقط (يسرّع إعادة الاتصال)
let waVersion;
B.fetchLatestBaileysVersion().then((v) => { waVersion = v.version; }).catch(() => {});

// العميل فعّال = الحساب غير موقوف والاشتراك ساري
export function isActiveCustomer(userId) {
  const user = db.prepare(`
    SELECT status, expires_at FROM users WHERE id = ? AND role = 'customer'
  `).get(userId);
  return subscriptionActive(user);
}

function assertCustomer(userId) {
  const exists = Number.isSafeInteger(userId) && userId > 0
    && db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'customer' AND status = 'active'").get(userId);
  if (!exists) throw new Error('حساب العميل غير موجود.');
}

function assertActiveCustomer(userId) {
  assertCustomer(userId);
  if (!isActiveCustomer(userId)) throw new Error('اشتراكك غير فعّال. تواصل مع المدير لتفعيله.');
}

// آخر الأحداث لكل عميل (آخر رد، آخر خطأ) — في الذاكرة
const activity = new Map();
export function getActivity(userId) {
  return activity.get(userId) || { replies: 0 };
}

export function getLinkStatus(userId) {
  assertCustomer(userId);
  const link = links.get(userId);
  if (!link) return { status: 'idle', activity: getActivity(userId) };

  return {
    status: link.status,
    qr: link.qr,
    code: link.code,
    message: link.message,
    summary: link.status === 'connected' && link.summary ? link.summary() : null,
    activity: getActivity(userId),
  };
}

// حالة مختصرة لكل العملاء (لصفحة المدير)
export function getAllStatuses() {
  const out = {};
  for (const [id, link] of links) out[id] = link.status;
  return out;
}

async function readRegistered(directory) {
  return isRegisteredDir(directory);
}

/**
 * يبدأ جلسة واتساب للعميل.
 * mode: 'qr' | 'phone' للربط الجديد، أو 'resume' لاستعادة جلسة مربوطة سابقًا.
 */
async function startSession(userId, mode, number = '') {
  const tag = `[عميل ${userId}]`;
  const directory = join(sessionsDir, String(userId));

  const link = {
    status: 'connecting',
    qr: '',
    code: '',
    message: '',
    socket: null,
    summary: null,
    retries: 0,
  };
  links.set(userId, link);

  function closeLink(message) {
    link.status = 'closed';
    link.qr = '';
    link.code = '';
    link.message = message;
    link.summary = null;
    const socket = link.socket;
    link.socket = null;
    try { socket?.end(new Error(message)); } catch {}
    try { link.closeStore?.(); } catch {}
    link.closeStore = null;
  }
  link.close = closeLink;

  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const store = await openAuthState(directory, tag);
    const { state, saveCreds } = store;
    link.closeStore = () => store.close?.();

    let saves = Promise.resolve();
    let requestedCode = false;

    const connect = () => {
      if (!isActiveCustomer(userId)) {
        closeLink('الاشتراك منتهي أو الحساب موقوف.');
        return;
      }

      const sock = makeSocket({
        auth: state,
        version: waVersion,
        browser: B.Browsers.macOS('Chrome'),
        logger,
        syncFullHistory: false,
        markOnlineOnConnect: false,
        // نتجاهل المجموعات والحالات والقنوات: البوت لا يرد عليها، وتخزين مفاتيحها يملأ القرص
        shouldIgnoreJid: (jid) => !!(B.isJidGroup(jid) || B.isJidBroadcast(jid) || B.isJidNewsletter(jid) || B.isJidStatusBroadcast(jid)),
        shouldSyncHistoryMessage: () => false,
      });
      link.socket = sock;

      link.summary = attachBot(sock, {
        userId,
        dir: directory,
        tag,
        isActive: () => isActiveCustomer(userId),
        onEvent: (type, info) => {
          const a = { ...getActivity(userId) };
          const at = new Date().toISOString();
          if (type === 'reply') {
            a.replies = (a.replies || 0) + 1;
            a.lastReply = { at, ...info };
          } else {
            a.lastError = { at, ...info };
          }
          activity.set(userId, a);
        },
      });

      sock.ev.on('creds.update', () => {
        saves = saves.then(saveCreds).catch(() => closeLink('تعذّر حفظ جلسة واتساب.'));
      });

      sock.ev.on('connection.update', async (update) => {
        if (link.socket !== sock) return;

        try {
          if (update.connection === 'open') {
            link.status = 'connected';
            link.qr = '';
            link.code = '';
            link.message = 'واتساب متصل والبوت يعمل.';
            link.retries = 0;
            markRegistered(directory);
            console.log(`${tag} ✅ متصل`);
            return;
          }

          if (update.connection === 'close') {
            link.socket = null;
            link.qr = '';
            link.code = '';
            const reason = update.lastDisconnect?.error?.output?.statusCode;

            if (reason === B.DisconnectReason.restartRequired) {
              await saves;
              connect();
              return;
            }

            if (reason === B.DisconnectReason.loggedOut) {
              console.log(`${tag} فُصل من واتساب`);
              try { link.closeStore?.(); } catch {}
              link.closeStore = null;
              await rm(directory, { recursive: true, force: true }).catch(() => {});
              closeLink('فُصل البوت من واتساب. اربطه من جديد.');
              return;
            }

            if (reason === 429 || /rate-overlimit/i.test(update.lastDisconnect?.error?.message || '')) {
              closeLink('واتساب قيّد محاولات الربط مؤقتًا. انتظر ساعة قبل إعادة المحاولة.');
              return;
            }

            // انقطاع عادي: نعيد الاتصال تلقائيًا إن كانت الجلسة مربوطة
            if (state.creds.registered) {
              link.retries++;
              link.status = 'connecting';
              link.message = 'انقطع الاتصال، جارٍ إعادة الاتصال…';
              const delay = Math.min(60000, 3000 * link.retries);
              setTimeout(() => { if (link.status === 'connecting' && !link.socket) connect(); }, delay);
              return;
            }

            closeLink('انتهت محاولة الربط. ابدأ محاولة جديدة.');
            return;
          }

          if (!update.qr || state.creds.registered || mode === 'resume') return;

          if (mode === 'qr') {
            link.status = 'waiting_qr';
            link.qr = update.qr;
          } else if (!requestedCode) {
            requestedCode = true;
            const code = await sock.requestPairingCode(number);
            if (link.socket !== sock || link.status === 'connected') return;
            link.status = 'waiting_code';
            link.code = code;
          }
        } catch (e) {
          if (link.socket === sock) {
            closeLink(/rate-overlimit/i.test(e?.message || '')
              ? 'واتساب قيّد محاولات الربط مؤقتًا. انتظر ساعة قبل إعادة المحاولة.'
              : 'تعذّر إكمال الربط. حاول لاحقًا.');
          }
        }
      });
    };

    connect();
  } catch {
    closeLink('تعذّر بدء جلسة واتساب.');
  }
}

export async function beginWhatsAppLink(userId, mode, phone = '') {
  assertActiveCustomer(userId);

  if (mode !== 'qr' && mode !== 'phone') throw new Error('اختر طريقة الربط.');

  const number = String(phone).trim().replace(/[\s()+-]/g, '');
  if (mode === 'phone' && !/^[1-9]\d{6,14}$/.test(number)) {
    throw new Error('اكتب رقم واتساب بالصيغة الدولية مع مفتاح الدولة.');
  }

  const current = links.get(userId);
  if (current && current.status !== 'closed') return getLinkStatus(userId);
  if (links.size >= Number(process.env.MAX_SESSIONS || 200)) throw new Error('المنصة ممتلئة حاليًا. تواصل مع المدير.');

  await startSession(userId, mode, number);
  return getLinkStatus(userId);
}

// فصل البوت عن رقم العميل وحذف الجلسة
export async function disconnectWhatsApp(userId) {
  assertCustomer(userId);
  const link = links.get(userId);
  const sock = link?.socket;
  if (link) link.socket = null;
  try { await sock?.logout(); } catch {}
  try { sock?.end(new Error('logout')); } catch {}
  try { link?.closeStore?.(); } catch {}
  await rm(join(sessionsDir, String(userId)), { recursive: true, force: true }).catch(() => {});
  links.delete(userId);
}

// تشغيل جلسة عميل مربوط سابقًا (بعد تجديد الاشتراك مثلًا)
export async function resumeSession(userId) {
  const current = links.get(userId);
  if (current && current.status !== 'closed') return;
  if (!isActiveCustomer(userId)) return;
  if (!(await readRegistered(join(sessionsDir, String(userId))))) return;
  await startSession(userId, 'resume');
}

// إيقاف جلسة عميل (عند الحذف أو الإيقاف)
export function stopSession(userId, message = 'أُوقفت الجلسة.') {
  links.get(userId)?.close?.(message);
}

export async function removeSessionFiles(userId) {
  stopSession(userId);
  links.delete(userId);
  activity.delete(userId);
  await rm(join(sessionsDir, String(userId)), { recursive: true, force: true }).catch(() => {});
  await rm(resolve(process.env.DATA_DIR || './auth', 'references', String(userId)), { recursive: true, force: true }).catch(() => {});
}

// عند تشغيل اللوحة: نعيد تشغيل جلسات العملاء المربوطة سابقًا
export async function resumeAllSessions() {
  if (!existsSync(sessionsDir)) return;
  let count = 0;
  for (const name of readdirSync(sessionsDir)) {
    const userId = Number(name);
    if (!Number.isSafeInteger(userId) || !isActiveCustomer(userId)) continue;
    if (!(await readRegistered(join(sessionsDir, name)))) continue;
    await startSession(userId, 'resume');
    count++;
  }
  console.log(`استُعيدت ${count} جلسة واتساب للعملاء`);
}

// إيقاف جلسات العملاء الموقوفين كل دقيقة
setInterval(() => {
  for (const [userId, link] of links) {
    if (link.status !== 'closed' && !isActiveCustomer(userId)) link.close('الاشتراك منتهي أو الحساب موقوف.');
  }
}, 60000).unref();
