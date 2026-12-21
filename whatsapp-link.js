import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import * as B from '@whiskeysockets/baileys';
import pino from 'pino';
import { db } from './db.js';

const makeSocket = B.makeWASocket || B.default;
const logger = pino({ level: 'silent' });
const sessionsDir = resolve(process.env.DATA_DIR || './auth', 'whatsapp');
const links = new Map();

function assertActiveCustomer(userId) {
  if (!Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('حساب العميل غير صالح.');
  }

  const row = db.prepare(`
    SELECT id FROM users
    WHERE id = ? AND role = 'customer' AND status = 'active'
  `).get(userId);

  if (!row) throw new Error('حساب العميل غير فعّال.');
}

export function getLinkStatus(userId) {
  assertActiveCustomer(userId);
  const link = links.get(userId);

  if (!link) return { status: 'idle' };

  return {
    status: link.status,
    qr: link.qr,
    code: link.code,
    message: link.message,
  };
}

export async function beginWhatsAppLink(userId, mode, phone = '') {
  assertActiveCustomer(userId);

  if (mode !== 'qr' && mode !== 'phone') {
    throw new Error('اختر طريقة الربط.');
  }

  const number = String(phone).trim().replace(/[\s()+-]/g, '');
  if (mode === 'phone' && !/^[1-9]\d{6,14}$/.test(number)) {
    throw new Error('اكتب رقم واتساب بالصيغة الدولية مع مفتاح الدولة.');
  }

  const current = links.get(userId);
  if (current && current.status !== 'closed') {
    return getLinkStatus(userId);
  }

  const link = {
    status: 'connecting',
    qr: '',
    code: '',
    message: '',
    socket: null,
  };

  // نحجز الجلسة قبل أول انتظار حتى لا تنشأ جلستان عند تكرار الضغط.
  links.set(userId, link);

  function closeLink(message) {
    link.status = 'closed';
    link.qr = '';
    link.code = '';
    link.message = message;
    const socket = link.socket;
    link.socket = null;
    socket?.end(new Error(message));
  }

  try {
    const directory = join(sessionsDir, String(userId));
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const { state, saveCreds } = await B.useMultiFileAuthState(directory);

    let saves = Promise.resolve();
    let requestedCode = false;

    function connect() {
      assertActiveCustomer(userId);

      const sock = makeSocket({
        auth: state,
        browser: B.Browsers.macOS('Chrome'),
        logger,
        syncFullHistory: false,
        markOnlineOnConnect: false,
      });

      link.socket = sock;

      sock.ev.on('creds.update', () => {
        saves = saves.then(saveCreds).catch(() => {
          closeLink('تعذّر حفظ جلسة واتساب.');
        });
      });

      sock.ev.on('connection.update', async (update) => {
        if (link.socket !== sock) return;

        try {
          assertActiveCustomer(userId);

          if (update.connection === 'close') {
            link.socket = null;
            link.qr = '';
            link.code = '';

            const reason = update.lastDisconnect?.error?.output?.statusCode;

            if (reason === B.DisconnectReason.restartRequired) {
              link.status = 'connecting';
              await saves;
              if (link.status === 'connecting') connect();
              return;
            }

            closeLink(reason === 429
              ? 'واتساب قيّد محاولات الربط مؤقتًا. انتظر قبل إعادة المحاولة.'
              : 'أُغلق اتصال واتساب.');
            return;
          }

          if (update.connection === 'open') {
            link.status = 'connected';
            link.qr = '';
            link.code = '';
            link.message = 'واتساب متصل.';
            return;
          }

          if (!update.qr || state.creds.registered) return;

          if (mode === 'qr') {
            link.status = 'waiting_qr';
            link.qr = update.qr;
          } else if (!requestedCode) {
            requestedCode = true;
            const code = await sock.requestPairingCode(number);
            if (link.socket !== sock || link.status === 'connected') return;

            assertActiveCustomer(userId);
            link.status = 'waiting_code';
            link.code = code;
          }
        } catch {
          if (link.socket === sock) {
            closeLink('تعذّر إكمال الربط. تحقق من حالة الحساب وحاول لاحقًا.');
          }
        }
      });
    }

    connect();
  } catch {
    closeLink('تعذّر بدء جلسة واتساب.');
  }

  return getLinkStatus(userId);
}
