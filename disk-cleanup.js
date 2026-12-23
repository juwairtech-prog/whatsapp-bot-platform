// تنظيف ملفات جلسات واتساب التي لا يحتاجها البوت (تملأ القرص بسرعة).
// يُستورد أولًا في server.js حتى يعمل قبل فتح قاعدة البيانات.
import { readdirSync, rmSync, statSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.env.DATA_DIR || './auth');

// مفاتيح المجموعات والحالات (الستوري) والقنوات — البوت يتجاهلها أصلًا،
// وأسرار الرسائل (message-secret) تُحفظ لكل رسالة/حالة وتتراكم بالآلاف ولا يحتاجها البوت.
const JUNK = /^(sender-key(-memory)?-.*(@g\.us|@broadcast|@newsletter)|message-secret-)/;

function sizeOf(file) {
  try {
    return statSync(file).size;
  } catch {
    return 0;
  }
}

export function pruneSessionDir(dir) {
  let removed = 0;
  let bytes = 0;
  let files;
  try {
    files = readdirSync(dir);
  } catch {
    return { removed, bytes };
  }
  for (const name of files) {
    const junk = JUNK.test(name)
      || name.endsWith('.tmp')
      || (name.endsWith('.bak') && !name.startsWith('creds'));
    if (!junk) continue;
    const file = join(dir, name);
    bytes += sizeOf(file);
    try {
      rmSync(file, { force: true });
      removed++;
    } catch {}
  }
  return { removed, bytes, left: files.length - removed };
}

const TYPES = ['sender-key-memory', 'sender-key', 'app-state-sync-version', 'app-state-sync-key', 'pre-key',
  'session', 'lid-mapping', 'device-list', 'tctoken', 'identity-key', 'message-secret', 'creds', 'auth.sqlite'];

// تقرير بأكثر أنواع الملفات حجمًا (للتشخيص في السجلات)
function usageReport(dir) {
  const totals = {};
  let files;
  try {
    files = readdirSync(dir);
  } catch {
    return '';
  }
  for (const name of files) {
    const type = TYPES.find((t) => name.startsWith(`${t}-`) || name.startsWith(`${t}.`)) || 'other';
    const t = (totals[type] ||= { n: 0, b: 0 });
    t.n++;
    t.b += sizeOf(join(dir, name));
  }
  return Object.entries(totals)
    .sort((x, y) => y[1].b - x[1].b)
    .slice(0, 4)
    .map(([k, v]) => `${k}=${v.n}ملف/${(v.b / 1048576).toFixed(1)}م`)
    .join(' ');
}

function dirSize(dir) {
  let total = 0;
  try {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      total += e.isDirectory() ? dirSize(p) : sizeOf(p);
    }
  } catch {}
  return total;
}

export function pruneAllSessions() {
  const base = join(root, 'whatsapp');
  if (!existsSync(base)) return;
  let removed = 0;
  let bytes = 0;
  const report = [];
  for (const name of readdirSync(base)) {
    const r = pruneSessionDir(join(base, name));
    removed += r.removed;
    bytes += r.bytes;
    report.push(`[${name}] ${r.left ?? 0} ملف: ${usageReport(join(base, name))}`);
  }
  console.log(`🧹 تنظيف الجلسات: حُذف ${removed} ملفًا (${(bytes / 1048576).toFixed(1)} ميجا)`);
  for (const line of report) console.log(`🧹 ${line}`);
  try {
    const top = readdirSync(root).map((n) => `${n}=${(dirSize(join(root, n)) / 1048576).toFixed(1)}م`).join(' ');
    console.log(`💾 مساحة مجلد البيانات: ${top}`);
  } catch {}
}

try {
  pruneAllSessions();
} catch (e) {
  console.error('تعذر تنظيف الجلسات:', e.message);
}

// تنظيف دوري كل 6 ساعات
setInterval(() => {
  try {
    pruneAllSessions();
  } catch {}
}, 6 * 60 * 60 * 1000).unref();
