import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import type { ContentDoc } from '../../content/types.js';
import { computeUnlocks, type ProgressMap, type StepProgress } from '../../logic/mastery.js';
import type { Db } from '../db.js';
import type { Pin } from '../pin.js';
import { RESERVED_VOICES, VOICE_ID_RE, type VoicePack } from '../voices.js';

export type Interaction = 'drag' | 'tap';
/** 'off' | 'device' | 목소리 팩 id. */
export type VoiceSetting = string;
export interface Settings {
  voice: VoiceSetting;
  interaction: Interaction;
}
export interface Profile {
  id: string;
  name: string;
  icon: string;
  settings: Settings;
}

const MAX_TEXT = 40;
const isObject = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const text = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '' && x.length <= MAX_TEXT;
const isInteraction = (x: unknown): x is Interaction => x === 'drag' || x === 'tap';
/** 설정에서 voice를 읽는다. 예전 boolean은 true·false 모두 'device'(아빠 결정: 기본값은 다 기기 음성). */
const readVoice = (v: unknown): VoiceSetting => (typeof v === 'string' ? v : 'device');
/** voice 값이 off·device·(주어진 목록의) 팩 id인지. installed가 없으면 id 형식만 본다. */
const isVoiceSetting = (v: unknown, installed?: ReadonlySet<string>): v is string =>
  typeof v === 'string' && (RESERVED_VOICES.includes(v) || (installed === undefined ? VOICE_ID_RE.test(v) : installed.has(v)));
/** 새 프로필·시드의 defaults: voice는 생략(boolean 포함)하면 'device'. 모르는 값이면 undefined. */
function parseDefaults(x: unknown, installed?: ReadonlySet<string>): Settings | undefined {
  if (!isObject(x) || !isInteraction(x['interaction'])) return undefined;
  const v = x['voice'];
  if (v === undefined || typeof v === 'boolean') return { voice: 'device', interaction: x['interaction'] };
  return isVoiceSetting(v, installed) ? { voice: v, interaction: x['interaction'] } : undefined;
}

interface Row {
  id: string;
  name: string;
  icon: string;
  settings_json: string;
}
const toProfile = (r: Row): Profile => {
  const s = JSON.parse(r.settings_json) as { voice?: unknown; interaction: Interaction };
  return { id: r.id, name: r.name, icon: r.icon, settings: { voice: readVoice(s.voice), interaction: s.interaction } };
};

export function loadProfile(db: Db, id: string): Profile | undefined {
  const r = db.prepare('SELECT id, name, icon, settings_json FROM profiles WHERE id = ?').get(id) as Row | undefined;
  return r === undefined ? undefined : toProfile(r);
}

export function loadProgress(db: Db, profileId: string): ProgressMap {
  const rows = db.prepare('SELECT step_id, json FROM progress WHERE profile_id = ?').all(profileId) as Array<{ step_id: string; json: string }>;
  return Object.fromEntries(rows.map((r) => [r.step_id, JSON.parse(r.json) as StepProgress]));
}

export function saveProgress(db: Db, profileId: string, p: StepProgress): void {
  db.prepare(
    'INSERT INTO progress (profile_id, step_id, json) VALUES (?, ?, ?) ON CONFLICT(profile_id, step_id) DO UPDATE SET json = excluded.json',
  ).run(profileId, p.stepId, JSON.stringify(p));
}

export const unlocked = (content: ContentDoc, progress: ProgressMap, interaction: Interaction): ProgressMap =>
  computeUnlocks(content, progress, interaction);

/** PROFILES_SEED_FILE을 읽어 프로필을 upsert한다(이름·아이콘만 갱신, settings는 유지). */
export function seedProfiles(db: Db, file: string): void {
  const fail = (why: string): never => {
    throw new Error(`PROFILES_SEED_FILE(${file}): ${why}`);
  };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
  if (!Array.isArray(raw)) return fail('배열이어야 합니다');
  const upsert = db.prepare(
    'INSERT INTO profiles (id, name, icon, settings_json) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, icon = excluded.icon',
  );
  const entries = raw.map((e: unknown) => {
    const defaults = isObject(e) ? parseDefaults(e['defaults']) : undefined;
    if (!isObject(e) || !text(e['id']) || !text(e['name']) || !text(e['icon']) || defaults === undefined) {
      return fail('각 항목은 {id,name,icon,defaults:{voice?,interaction}}이어야 합니다');
    }
    return { id: e['id'], name: e['name'], icon: e['icon'], defaults };
  });
  db.transaction(() => {
    for (const e of entries) upsert.run(e.id, e.name, e.icon, JSON.stringify(e.defaults));
  })();
}

export function registerProfileRoutes(app: FastifyInstance, db: Db, content: ContentDoc, pin: Pin, voices: readonly VoicePack[] = []): void {
  const installed: ReadonlySet<string> = new Set(voices.map((p) => p.id));
  const guard = { onRequest: pin.requireParent };
  const bad = (reply: { code(n: number): { send(b: unknown): unknown } }, error: string) => reply.code(400).send({ error });
  const notFound = (reply: { code(n: number): { send(b: unknown): unknown } }) => reply.code(404).send({ error: '찾을 수 없습니다' });

  app.get('/api/profiles', async () =>
    (db.prepare('SELECT id, name, icon, settings_json FROM profiles ORDER BY rowid').all() as Row[]).map(toProfile),
  );

  app.post('/api/profiles', guard, async (req, reply) => {
    const b = req.body;
    const defaults = isObject(b) ? parseDefaults(b['defaults'], installed) : undefined;
    if (!isObject(b) || !text(b['name']) || !text(b['icon']) || defaults === undefined) return bad(reply, 'name, icon, defaults({voice?, interaction})가 필요합니다');
    const id = randomUUID();
    db.prepare('INSERT INTO profiles (id, name, icon, settings_json) VALUES (?, ?, ?, ?)').run(
      id,
      b['name'].trim(),
      b['icon'],
      JSON.stringify(defaults),
    );
    return reply.code(201).send({ id });
  });

  app.put<{ Params: { id: string } }>('/api/profiles/:id', guard, async (req, reply) => {
    const b = req.body;
    const hasName = isObject(b) && b['name'] !== undefined;
    const hasIcon = isObject(b) && b['icon'] !== undefined;
    if (!isObject(b) || (!hasName && !hasIcon) || (hasName && !text(b['name'])) || (hasIcon && !text(b['icon']))) {
      return bad(reply, 'name 또는 icon이 필요합니다');
    }
    const cur = loadProfile(db, req.params.id);
    if (cur === undefined) return notFound(reply);
    db.prepare('UPDATE profiles SET name = ?, icon = ? WHERE id = ?').run(
      hasName ? (b['name'] as string).trim() : cur.name,
      hasIcon ? (b['icon'] as string) : cur.icon,
      cur.id,
    );
    return {};
  });

  // 🔒 조작 방식만. 목소리는 아이가 바꿀 수 있도록 PIN 없는 /voice 경로로 나뉘었다.
  app.put<{ Params: { id: string } }>('/api/profiles/:id/settings', guard, async (req, reply) => {
    const b = req.body;
    if (!isObject(b) || b['voice'] !== undefined || !isInteraction(b['interaction'])) {
      return bad(reply, 'interaction(drag|tap)만 받습니다(목소리는 PUT /voice)');
    }
    const cur = loadProfile(db, req.params.id);
    if (cur === undefined) return notFound(reply);
    db.prepare('UPDATE profiles SET settings_json = ? WHERE id = ?').run(JSON.stringify({ ...cur.settings, interaction: b['interaction'] }), cur.id);
    return {};
  });

  // PIN 없음: 아이도 목소리를 바꾼다(off | device | 설치된 팩 id).
  app.put<{ Params: { id: string } }>('/api/profiles/:id/voice', async (req, reply) => {
    const b = req.body;
    if (!isObject(b) || Object.keys(b).length !== 1 || !isVoiceSetting(b['voice'], installed)) {
      return bad(reply, 'voice(off|device|설치된 목소리 id)만 받습니다');
    }
    const cur = loadProfile(db, req.params.id);
    if (cur === undefined) return notFound(reply);
    const settings: Settings = { ...cur.settings, voice: b['voice'] };
    db.prepare('UPDATE profiles SET settings_json = ? WHERE id = ?').run(JSON.stringify(settings), cur.id);
    return { settings };
  });

  // 권 완료 카드를 이미 보인 권. book_complete 이벤트가 서버에 있으면 보인 것이다(기기가 달라도 다시 보이지 않게).
  const shownBooks = db.prepare(
    "SELECT DISTINCT json_extract(payload_json, '$.bookId') AS book_id FROM events WHERE profile_id = ? AND type = 'book_complete' ORDER BY book_id",
  );
  app.get<{ Params: { id: string } }>('/api/profiles/:id/achievements', async (req, reply) => {
    const p = loadProfile(db, req.params.id);
    if (p === undefined) return notFound(reply);
    return { bookIds: (shownBooks.all(p.id) as Array<{ book_id: string | null }>).flatMap((r) => (r.book_id === null ? [] : [r.book_id])) };
  });

  app.get<{ Params: { id: string } }>('/api/profiles/:id/progress', async (req, reply) => {
    const p = loadProfile(db, req.params.id);
    if (p === undefined) return notFound(reply);
    return unlocked(content, loadProgress(db, p.id), p.settings.interaction);
  });
}
