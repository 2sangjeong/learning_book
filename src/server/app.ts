import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { ServerConfig } from './config.js';
import { registerProbeRoute } from './routes/probe.js';

const CSP = "default-src 'self'";

export async function buildApp(cfg: ServerConfig): Promise<FastifyInstance> {
  const app = Fastify();

  // 외부 연결 0건: 정적 파일·404·오류를 포함한 모든 응답에 CSP를 붙인다.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('content-security-policy', CSP);
  });

  app.get('/api/health', async () => ({
    ok: true,
    version: cfg.version,
    stage: cfg.stage,
    contentVersion: null,
  }));

  registerProbeRoute(app, cfg);

  const staticDir = cfg.staticDir ?? resolve(dirname(fileURLToPath(import.meta.url)), '../client');
  if (existsSync(staticDir)) {
    await app.register(fastifyStatic, { root: staticDir });
  }

  return app;
}
