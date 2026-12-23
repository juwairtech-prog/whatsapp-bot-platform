// تخزين جلسة واتساب في ملف SQLite واحد بدل عشرات الآلاف من الملفات الصغيرة.
// الملفات الصغيرة تستهلك مساحة القرص بسرعة (كل ملف يحجز 4KB على الأقل).
// عند أول تشغيل: تُنقل الجلسة القديمة تلقائيًا دون الحاجة لإعادة الربط.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as B from '@whiskeysockets/baileys';

const KEEP = new Set(['auth.sqlite', 'auth.sqlite-wal', 'auth.sqlite-shm', 'labels.json', 'registered']);

function deleteOldFiles(dir) {
  let n = 0;
  for (const name of readdirSync(dir)) {
    if (KEEP.has(name)) continue;
    if (!name.endsWith('.json') && !name.endsWith('.bak') && !name.endsWith('.tmp')) continue;
    rmSync(join(dir, name), { force: true });
    n++;
  }
  return n;
}

/**
 * يفتح جلسة العميل من SQLite (وينقل الملفات القديمة إليه أول مرة).
 * يعيد { state, saveCreds, close }.
 */
export async function openAuthState(dir, tag = '') {
  const dbPath = join(dir, 'auth.sqlite');
  const hadSqlite = existsSync(dbPath);
  const hasOldFiles = existsSync(join(dir, 'creds.json'));

  if (!hadSqlite && hasOldFiles) {
    const started = Date.now();
    let sqlite;
    try {
      const old = await B.useMultiFileAuthState(dir);
      sqlite = await B.useSqliteAuthState({ dbPath, driver: 'node:sqlite' });
      const result = await B.migrateAuthState({ from: old.state, to: sqlite.state, verify: true, batchSize: 500 });
      await sqlite.saveCreds();
      if (!result.verified) throw new Error(`تحقق النقل فشل: ${result.warnings.slice(0, 3).join(' | ')}`);
      if (old.state.creds.registered) writeFileSync(join(dir, 'registered'), '1');
      const removed = deleteOldFiles(dir);
      console.log(`${tag} 📦 نُقلت الجلسة إلى SQLite في ${Math.round((Date.now() - started) / 1000)}ث وحُذف ${removed} ملفًا قديمًا`);
      return sqlite;
    } catch (e) {
      console.error(`${tag} تعذر نقل الجلسة إلى SQLite — سأكمل بالملفات القديمة:`, e.message);
      try { sqlite?.close(); } catch {}
      rmSync(dbPath, { force: true });
      rmSync(`${dbPath}-wal`, { force: true });
      rmSync(`${dbPath}-shm`, { force: true });
      const old = await B.useMultiFileAuthState(dir);
      return { ...old, close: () => {} };
    }
  }

  return B.useSqliteAuthState({ dbPath, driver: 'node:sqlite' });
}

// هل هذه الجلسة مربوطة سابقًا؟ (بدون فتح قاعدة البيانات)
export function isRegisteredDir(dir) {
  return existsSync(join(dir, 'registered'))
    || (existsSync(join(dir, 'creds.json')) && /"registered":\s*true/.test(safeRead(join(dir, 'creds.json'))));
}

export function markRegistered(dir) {
  try {
    writeFileSync(join(dir, 'registered'), '1');
  } catch {}
}

function safeRead(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}
