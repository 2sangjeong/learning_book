import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { ServerConfig } from '../config.js';

export const PROBE_BODY_LIMIT = 16 * 1024;

/** 실기 프로브 결과를 받아 DATA_DIR/probe-reports.jsonl에 한 줄씩 붙인다. staging에서만 등록한다. */
export function registerProbeRoute(app: FastifyInstance, cfg: ServerConfig): void {
  if (cfg.stage !== 'staging') return;
  const file = join(cfg.dataDir, 'probe-reports.jsonl');

  app.post('/api/probe-report', { bodyLimit: PROBE_BODY_LIMIT }, async (req, reply) => {
    const report = req.body;
    if (report === null || typeof report !== 'object' || Array.isArray(report)) {
      return reply.code(400).send({ error: 'JSON 객체가 필요합니다' });
    }
    const receivedAt = new Date(cfg.now?.() ?? Date.now()).toISOString();
    await mkdir(cfg.dataDir, { recursive: true });
    await appendFile(file, `${JSON.stringify({ receivedAt, report })}\n`);
    return reply.code(204).send();
  });
}
