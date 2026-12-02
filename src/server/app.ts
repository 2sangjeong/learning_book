import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { loadContentFile } from '../content/loader.js';
import type { ServerConfig } from './config.js';
import { registerContentRoute } from './routes/content.js';
import { registerProbeRoute } from './routes/probe.js';

const CSP = "default-src 'self'";

export async function buildApp(cfg: ServerConfig): Promise<FastifyInstance> {
  // 내용은 시작 때 한 번 읽고 검증한다. 잘못되면 ContentError가 나가고 main이 exit(1)한다.
  const content = loadContentFile(cfg.contentFile);
  const app = Fastify();

  // 외부 연결 0건: 정적 파일·404·오류를 포함한 모든 응답에 CSP를 붙인다.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('content-security-policy', CSP);
  });

  app.get('/api/health', async () => ({
    ok: true,
    version: cfg.version,
    stage: cfg.stage,
    contentVersion: content.version,
  }));

  registerContentRoute(app, content);
  registerProbeRoute(app, cfg);

  const staticDir = cfg.staticDir ?? resolve(dirname(fileURLToPath(import.meta.url)), '../client');
  if (existsSync(staticDir)) {
    await app.register(fastifyStatic, { root: staticDir });
  }

  return app;
}
