import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { DEVICES } from '../../logic/events.js';

/** 첫 화면까지 걸린 시간(K2)을 DATA_DIR/perf.jsonl에 한 줄씩 붙인다. */
export function registerPerfRoute(app: FastifyInstance, dataDir: string): void {
  const file = join(dataDir, 'perf.jsonl');
  app.post('/api/perf', { bodyLimit: 1024 }, async (req, reply) => {
    const b = req.body as Record<string, unknown> | null;
    const ok =
      b !== null && typeof b === 'object' && !Array.isArray(b) &&
      typeof b['msToMenu'] === 'number' && Number.isFinite(b['msToMenu']) && b['msToMenu'] >= 0 &&
      typeof b['device'] === 'string' && (DEVICES as readonly string[]).includes(b['device']) &&
      typeof b['ts'] === 'string' && b['ts'] !== '';
    if (!ok) return reply.code(400).send({ error: '{msToMenu, device, ts}가 필요합니다' });
    await mkdir(dataDir, { recursive: true });
    await appendFile(file, `${JSON.stringify({ msToMenu: b['msToMenu'], device: b['device'], ts: b['ts'] })}\n`);
    return reply.code(204).send();
  });
}
