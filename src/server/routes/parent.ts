import type { FastifyInstance } from 'fastify';
import type { ContentDoc } from '../../content/types.js';
import { DEVICES } from '../../logic/events.js';
import { applyConfirm, MasteryError } from '../../logic/mastery.js';
import type { Db } from '../db.js';
import type { Pin } from '../pin.js';
import { loadProfile, loadProgress, saveProgress, unlocked } from './profiles.js';

/** X-Parent-Token이 필요한 경로(K15 테스트가 이 배열을 돈다). */
export const PARENT_ROUTES: Array<{ method: string; url: string }> = [
  { method: 'POST', url: '/api/profiles' },
  { method: 'PUT', url: '/api/profiles/:id' },
  { method: 'PUT', url: '/api/profiles/:id/settings' },
  { method: 'POST', url: '/api/profiles/:id/steps/:stepId/confirm' },
  { method: 'GET', url: '/api/parent/summary' },
];

export function registerParentRoutes(app: FastifyInstance, db: Db, content: ContentDoc, pin: Pin, now: () => number): void {
  const guard = { onRequest: pin.requireParent };
  const steps = new Map(content.books.flatMap((b) => b.steps).map((s) => [s.id, s]));
  const logConfirm = db.prepare('INSERT INTO parent_log (ts, action, profile_id, step_id, device) VALUES (?, ?, ?, ?, ?)');

  app.post<{ Params: { id: string; stepId: string } }>('/api/profiles/:id/steps/:stepId/confirm', guard, async (req, reply) => {
    const profile = loadProfile(db, req.params.id);
    const step = steps.get(req.params.stepId);
    if (profile === undefined || step === undefined) return reply.code(404).send({ error: '찾을 수 없습니다' });
    const h = req.headers['x-device'];
    const device = typeof h === 'string' && (DEVICES as readonly string[]).includes(h) ? h : 'other';
    const ts = new Date(now()).toISOString();
    const tx = db.transaction(() => {
      const progress = unlocked(content, loadProgress(db, profile.id), profile.settings.interaction);
      const cur = progress[step.id];
      if (cur === undefined) throw new MasteryError('not-ready');
      saveProgress(db, profile.id, applyConfirm(cur, step, ts));
      logConfirm.run(ts, 'confirm', profile.id, step.id, device);
    });
    try {
      tx();
    } catch (e) {
      if (e instanceof MasteryError) return reply.code(409).send({ error: e.code });
      throw e;
    }
    return unlocked(content, loadProgress(db, profile.id), profile.settings.interaction);
  });

  interface Agg {
    profile_id: string;
    step_id: string;
    attempts: number;
    helps: number;
    avg_ms: number | null;
  }
  const agg = db.prepare(`
    SELECT profile_id, step_id,
      SUM(type = 'answer') AS attempts,
      SUM(type = 'help_count_together') AS helps,
      AVG(CASE WHEN type = 'answer' AND json_extract(payload_json, '$.correct') = 1
                    AND COALESCE(json_extract(payload_json, '$.stage'), '') <> 'equation'
               THEN json_extract(payload_json, '$.msSinceProblemStart') END) AS avg_ms
    FROM events WHERE json_extract(payload_json, '$.mode') IS NULL GROUP BY profile_id, step_id ORDER BY profile_id, step_id`);
  const confirmations = db.prepare("SELECT ts, device FROM parent_log WHERE action = 'confirm' AND profile_id = ? AND step_id = ? ORDER BY id");
  const completedAt = db.prepare('SELECT json FROM progress WHERE profile_id = ? AND step_id = ?');

  app.get('/api/parent/summary', guard, async () =>
    (agg.all() as Agg[]).map((r) => {
      const stored = completedAt.get(r.profile_id, r.step_id) as { json: string } | undefined;
      return {
        profileId: r.profile_id,
        stepId: r.step_id,
        attempts: r.attempts,
        helps: r.helps,
        avgMs: r.avg_ms === null ? null : Math.round(r.avg_ms),
        completedAt: stored === undefined ? null : ((JSON.parse(stored.json) as { completedAt?: string }).completedAt ?? null),
        confirmations: confirmations.all(r.profile_id, r.step_id),
      };
    }),
  );
}
