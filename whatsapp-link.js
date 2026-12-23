import { mkdir, readFile, rm } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as B from '@whiskeysockets/baileys';
import pino from 'pino';
import { db } from './db.js';
import { attachBot, DEFAULT_LABEL } from './bot-engine.js';

const makeSocket = B.makeWASocket || B.default;
const logger = pino({ level: 'silent' });
const sessionsDir = resolve(process.env.DATA_DIR || './auth', 'whatsapp');
const links = new Map();

db.exec(`
  CREATE TABLE IF NOT EXISTS bot_settings (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    label_name TEXT NOT NULL DEFAULT '${DEFAULT_LABEL}'
  );
`);

function isActiveCustomer(userId) {
  return !!db.prepare(`
    SELECT id FROM users WHERE id = ? AND role = 'customer' AND status = 'active'
  `).get(userId);
}

function assertActiveCustomer(userId) {
  if (!Number.isSafeInteger(userId) || userId < 1 || !isActiveCustomer(userId)) {
    throw new Error('حساب العميل غير فعّال.');
  }
}

export function getLabelName(userId) {
  return db.prepare('SELECT label_name FROM bot_settings WHERE user_id = ?').get(userId)?.label_name
    || DEFAULT_LABEL;
}

export function setLabelName(userId, name) {
  assertActiveCustomer(userId);
  const label = String(name || '').trim();
  if (!label || label.length > 60) throw new Error('اكتب اسم تصنيف من 1 إلى 60 حرفًا.');
  db.prepare(`
    INSERT INTO bot_settings (user_id, label_name) VALUES (?, ?)
    ON CONFLICT(user_id) DO UPDATE SET label_name = excluded.label_name
  `).run(userId, label);
}

export function getLinkStatus(userId) {
  assertActiveCustomer(userId);
  const link = links.get(userId);
  if (!link) return { status: 'idle', labelName: getLabelName(userId) };

  return {
    status: link.status,
    qr: link.qr,
    code: link.code,
    message: link.message,
    labelName: getLabelName(userId),
    summary: link.status === 'connected' && link.summary ? link.summary() : null,
    lastActivity: link.lastActivity,
  };
}

// حالة مختصرة لكل العملاء (لصفحة المدير)
export function getAllStatuses() {
  const out = {};
  for (const [id, link] of links) out[id] = link.status;
  return out;
}

async function readRegistered(directory) {
  try {
    const creds = JSON.parse(await readFile(join(directory, 'creds.json'), 'utf8'));
    return !!creds.registered;
  } catch {
    return false;
  }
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
    lastActivity: null,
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
  }
  link.close = closeLink;

  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const { state, saveCreds } = await B.useMultiFileAuthState(directory);

    let saves = Promise.resolve();
    let requestedCode = false;

    const connect = () => {
      if (!isActiveCustomer(userId)) {
        closeLink('حساب العميل موقوف.');
        return;
      }

      const sock = makeSocket({
        auth: state,
        browser: B.Browsers.macOS('Chrome'),
        logger,
        syncFullHistory: false,
        markOnlineOnConnect: false,
      });
      link.socket = sock;

      link.summary = attachBot(sock, {
        dir: directory,
        tag,
        getLabelName: () => getLabelName(userId),
        onActivity: () => { link.lastActivity = new Date().toISOString(); },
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

  await startSession(userId, mode, number);
  return getLinkStatus(userId);
}

// فصل البوت عن رقم العميل وحذف الجلسة
export async function disconnectWhatsApp(userId) {
  assertActiveCustomer(userId);
  const link = links.get(userId);
  const sock = link?.socket;
  if (link) link.socket = null;
  try { await sock?.logout(); } catch {}
  try { sock?.end(new Error('logout')); } catch {}
  await rm(join(sessionsDir, String(userId)), { recursive: true, force: true }).catch(() => {});
  links.delete(userId);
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
    if (link.status !== 'closed' && !isActiveCustomer(userId)) link.close('حساب العميل موقوف.');
  }
}, 60000).unref();
