import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';

export type Db = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS household (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  pin_hash BLOB NOT NULL,
  pin_salt BLOB NOT NULL,
  fail_count INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  settings_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  event_id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  step_id TEXT NOT NULL,
  type TEXT NOT NULL,
  ts TEXT NOT NULL,
  device TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  received_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_profile_step ON events (profile_id, step_id);
CREATE TABLE IF NOT EXISTS progress (
  profile_id TEXT NOT NULL,
  step_id TEXT NOT NULL,
  json TEXT NOT NULL,
  PRIMARY KEY (profile_id, step_id)
);
CREATE TABLE IF NOT EXISTS parent_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  action TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  step_id TEXT NOT NULL,
  device TEXT NOT NULL
);
`;

/** DATA_DIR/mathbook.sqlite를 열고(없으면 만들고) 테이블을 보장한다. */
export function openDb(dataDir: string): Db {
  mkdirSync(dataDir, { recursive: true });
  const db = new Database(join(dataDir, 'mathbook.sqlite'));
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);
  return db;
}
