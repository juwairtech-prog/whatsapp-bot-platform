import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const dataRoot = resolve(process.env.DATA_DIR || './auth');
const dataDir = join(dataRoot, 'dashboard');
mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(join(dataDir, 'accounts.sqlite'));

db.exec('PRAGMA foreign_keys = ON');
db.exec('PRAGMA busy_timeout = 5000');
db.exec('PRAGMA journal_mode = WAL');

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
db.exec(schema);

// ===== ترقيات قاعدة البيانات (تُطبَّق مرة واحدة وبأمان على القواعد القديمة) =====
function hasColumn(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
}

function addColumn(table, column, definition) {
  if (!hasColumn(table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

// expires_at: نهاية الاشتراك (ثوانٍ Unix). NULL = بدون حد.
addColumn('users', 'expires_at', 'INTEGER');
addColumn('users', 'phone', "TEXT NOT NULL DEFAULT ''");
addColumn('users', 'note', "TEXT NOT NULL DEFAULT ''");
addColumn('users', 'last_login', 'TEXT');

db.exec(`
  CREATE TABLE IF NOT EXISTS ai_keys (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    label TEXT NOT NULL,
    secret TEXT NOT NULL,
    hint TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'unknown',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS ai_keys_user ON ai_keys(user_id);

  CREATE TABLE IF NOT EXISTS rules (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    target_type TEXT NOT NULL CHECK (target_type IN ('label', 'chat')),
    target_value TEXT NOT NULL,
    key_id INTEGER, -- 0 = مفتاح المنصة
    model TEXT NOT NULL DEFAULT '',
    speed TEXT NOT NULL DEFAULT 'fast',
    reply_style TEXT NOT NULL DEFAULT 'brief',
    instructions TEXT NOT NULL DEFAULT '',
    reference_text TEXT NOT NULL DEFAULT '',
    reference_file TEXT NOT NULL DEFAULT '',
    delay_min INTEGER NOT NULL DEFAULT 0,
    delay_max INTEGER NOT NULL DEFAULT 0,
    quote_reply INTEGER NOT NULL DEFAULT 1,
    answer_text INTEGER NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 1,
    replies INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS rules_user ON rules(user_id);
`);

// الإعداد القديم (تصنيف واحد لكل عميل) يتحول إلى تخصيص في النظام الجديد
try {
  const old = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='bot_settings'"
  ).get();
  if (old) {
    const rows = db.prepare('SELECT user_id, label_name FROM bot_settings').all();
    for (const r of rows) {
      const exists = db.prepare('SELECT 1 FROM rules WHERE user_id = ?').get(r.user_id);
      if (!exists) {
        db.prepare(`
          INSERT INTO rules (user_id, name, target_type, target_value, key_id)
          VALUES (?, ?, 'label', ?, 0)
        `).run(r.user_id, `تصنيف ${r.label_name}`, r.label_name);
      }
    }
    db.exec('DROP TABLE bot_settings');
  }
} catch (e) {
  console.error('تعذر ترحيل الإعدادات القديمة:', e.message);
}

export const nowSec = () => Math.floor(Date.now() / 1000);

// هل اشتراك العميل فعّال الآن؟
export function subscriptionActive(user) {
  if (!user || user.status !== 'active') return false;
  return user.expires_at === null || user.expires_at === undefined || user.expires_at > nowSec();
}
