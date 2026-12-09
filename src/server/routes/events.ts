import type { FastifyInstance } from 'fastify';
import type { ContentDoc } from '../../content/types.js';
import { type Event, validateEvent } from '../../logic/events.js';
import { applySolve, type ProgressMap } from '../../logic/mastery.js';
import type { Db } from '../db.js';
import { loadProfile, loadProgress, saveProgress, unlocked } from './profiles.js';

export const MAX_BATCH = 100;

export function registerEventRoutes(app: FastifyInstance, db: Db, content: ContentDoc, now: () => number): void {
  const steps = new Map(content.books.flatMap((b) => b.steps).map((s) => [s.id, s]));
  const insert = db.prepare(
    'INSERT OR IGNORE INTO events (event_id, profile_id, step_id, type, ts, device, payload_json, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );

  app.post<{ Params: { id: string } }>('/api/profiles/:id/events', async (req, reply) => {
    const profile = loadProfile(db, req.params.id);
    if (profile === undefined) return reply.code(404).send({ error: '찾을 수 없습니다' });
    const batch = req.body;
    if (!Array.isArray(batch) || batch.length > MAX_BATCH) return reply.code(400).send({ error: `이벤트 배열(최대 ${MAX_BATCH}개)이 필요합니다` });

    const receivedAt = new Date(now()).toISOString();
    const interaction = profile.settings.interaction;
    const tx = db.transaction(() => {
      let accepted = 0;
      let duplicates = 0;
      let rejected = 0;
      let progress: ProgressMap = loadProgress(db, profile.id);
      for (const raw of batch as unknown[]) {
        const ev: Event | null = validateEvent(raw);
        if (ev === null) {
          rejected += 1;
          continue;
        }
        const { eventId, ts, device, stepId, type, ...payload } = ev;
        // 내용에 없는 단계의 이벤트는 저장하지 않는다(DB가 임의 stepId로 커지지 않게). 클라이언트는 rejected를 받으면 보관함에서 지운다.
        const step = steps.get(stepId);
        if (step === undefined) {
          rejected += 1;
          continue;
        }
        const info = insert.run(eventId, profile.id, stepId, type, ts, device, JSON.stringify(payload), receivedAt);
        if (info.changes === 0) {
          duplicates += 1;
          continue;
        }
        accepted += 1;
        // 나머지는 기록만 한다. 그림→식의 식 고르기(stage 'equation')는 맞아도 풀이로 세지 않는다: 합까지 맞힌 answer만 센다.
        // 복습·미리 하기(mode)는 기록만 하고 진도에 세지 않는다.
        if (type !== 'answer' || ev['mode'] !== undefined || ev['correct'] !== true || ev['stage'] === 'equation') continue;
        progress = unlocked(content, progress, interaction);
        const cur = progress[stepId];
        if (cur === undefined) continue;
        const next = applySolve(cur, step, { problemKey: ev['problemKey'] as string, clean: ev['helpShown'] === false, ts: receivedAt });
        if (next !== cur) {
          progress = { ...progress, [stepId]: next };
          saveProgress(db, profile.id, next);
        }
      }
      return { accepted, duplicates, rejected, progress: unlocked(content, progress, interaction) };
    });
    return tx();
  });
}
