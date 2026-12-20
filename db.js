import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dataDir = resolve(process.env.DATA_DIR || './auth', 'dashboard');
mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(join(dataDir, 'accounts.sqlite'));

db.exec('PRAGMA foreign_keys = ON');
db.exec('PRAGMA busy_timeout = 5000');

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
db.exec(schema);
