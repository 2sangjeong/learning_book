import { pathToFileURL } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

export async function start(env: Record<string, string | undefined>): Promise<FastifyInstance> {
  const cfg = loadConfig(env);
  const app = await buildApp(cfg);
  await app.listen({ host: '0.0.0.0', port: cfg.port });
  return app;
}

/* v8 ignore start -- 프로세스 진입점: 스테이징 health 실행으로 확인한다 */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  start(process.env).catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
/* v8 ignore stop */
