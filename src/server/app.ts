import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { loadContentFile } from '../content/loader.js';
import type { ServerConfig } from './config.js';
import { openDb } from './db.js';
import { registerPin } from './pin.js';
import { registerContentRoute } from './routes/content.js';
import { registerEventRoutes } from './routes/events.js';
import { registerParentRoutes } from './routes/parent.js';
import { registerPerfRoute } from './routes/perf.js';
import { registerProbeRoute } from './routes/probe.js';
import { registerProfileRoutes, seedProfiles } from './routes/profiles.js';
import { registerVoiceRoutes } from './routes/voices.js';
import { loadVoicePacks } from './voices.js';

const CSP = "default-src 'self'";

export async function buildApp(cfg: ServerConfig): Promise<FastifyInstance> {
  // 내용은 시작 때 한 번 읽고 검증한다. 잘못되면 ContentError가 나가고 main이 exit(1)한다.
  const content = loadContentFile(cfg.contentFile);
  const app = Fastify();

  // 외부 연결 0건: 정적 파일·404·오류를 포함한 모든 응답에 CSP를 붙인다.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('content-security-policy', CSP);
  });

  // 실기 프로브는 스테이징 진단용이다. 운영에서는 페이지와 서비스워커도 내주지 않는다(/api/probe-report는 등록하지 않는다).
  if (cfg.stage !== 'staging') {
    app.addHook('onRequest', async (req, reply) => {
      const path = req.url.split('?')[0];
      if (path === '/probe.html' || path === '/probe-sw.js') return reply.code(404).send({ error: '찾을 수 없습니다' });
    });
  }

  app.get('/api/health', async () => ({
    ok: true,
    version: cfg.version,
    stage: cfg.stage,
    contentVersion: content.version,
  }));

  const now = (): number => cfg.now?.() ?? Date.now();
  const db = openDb(cfg.dataDir);
  app.addHook('onClose', async () => {
    db.close();
  });
  if (cfg.profilesSeedFile !== undefined) seedProfiles(db, cfg.profilesSeedFile);

  // 목소리 팩은 시작할 때 한 번 읽는다(바꾸면 컨테이너를 다시 띄운다). 형식이 틀린 팩은 건너뛰고 로그만 남긴다.
  const voices = cfg.voicesDir === undefined ? [] : loadVoicePacks(cfg.voicesDir, (m) => console.error(m));

  registerContentRoute(app, content);
  const pin = registerPin(app, db, now);
  registerProfileRoutes(app, db, content, pin, voices);
  registerVoiceRoutes(app, voices);
  registerEventRoutes(app, db, content, now);
  registerParentRoutes(app, db, content, pin, now);
  registerPerfRoute(app, cfg.dataDir);
  registerProbeRoute(app, cfg);

  const staticDir = cfg.staticDir ?? resolve(dirname(fileURLToPath(import.meta.url)), '../client');
  if (existsSync(staticDir)) {
    await app.register(fastifyStatic, { root: staticDir });
  }

  return app;
}
