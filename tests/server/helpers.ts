import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/server/app.js';
import type { ServerConfig } from '../../src/server/config.js';
import { REAL_CONTENT } from '../fixtures/paths.js';

export const newDataDir = (): string => mkdtempSync(join(tmpdir(), 'mathbook-t8-'));

export interface Harness {
  app: FastifyInstance;
  cfg: ServerConfig;
  clock: { t: number };
}

/** 새 DATA_DIR(또는 지정한 것)과 주입한 시계로 앱을 만든다. */
export async function makeApp(opts: { dataDir?: string; clock?: { t: number }; profilesSeedFile?: string; voicesDir?: string } = {}): Promise<Harness> {
  const clock = opts.clock ?? { t: 1_800_000_000_000 };
  const cfg: ServerConfig = {
    port: 0,
    stage: 'staging',
    version: 'test',
    dataDir: opts.dataDir ?? newDataDir(),
    contentFile: REAL_CONTENT,
    staticDir: join(tmpdir(), 'no-such-static-dir'),
    now: () => clock.t,
    ...(opts.profilesSeedFile === undefined ? {} : { profilesSeedFile: opts.profilesSeedFile }),
    ...(opts.voicesDir === undefined ? {} : { voicesDir: opts.voicesDir }),
  };
  return { app: await buildApp(cfg), cfg, clock };
}

export async function setupPin(h: Harness, pin = '4821'): Promise<string> {
  const r = await h.app.inject({ method: 'POST', url: '/api/pin/setup', payload: { pin } });
  if (r.statusCode !== 201) throw new Error('PIN setup 실패 ' + r.statusCode);
  return verifyPin(h, pin);
}

export async function verifyPin(h: Harness, pin: string): Promise<string> {
  const r = await h.app.inject({ method: 'POST', url: '/api/pin/verify', payload: { pin } });
  if (r.statusCode !== 200) throw new Error('PIN verify 실패 ' + r.statusCode);
  return (r.json() as { token: string }).token;
}

export async function createProfile(h: Harness, token: string, name = '아이1', interaction: 'drag' | 'tap' = 'drag'): Promise<string> {
  const r = await h.app.inject({
    method: 'POST',
    url: '/api/profiles',
    headers: { 'x-parent-token': token },
    payload: { name, icon: 'star', defaults: { voice: false, interaction } },
  });
  if (r.statusCode !== 201) throw new Error('프로필 생성 실패 ' + r.statusCode);
  return (r.json() as { id: string }).id;
}

let seq = 0;
export function answerEvent(stepId: string, problemKey: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  seq += 1;
  return {
    eventId: 'e-' + seq + '-' + Math.random().toString(16).slice(2),
    ts: '2026-12-10T19:03:12+09:00',
    device: 'ipad',
    stepId,
    type: 'answer',
    value: 1,
    correct: true,
    helpShown: false,
    problemKey,
    msSinceProblemStart: 1000,
    ...over,
  };
}

export async function postEvents(h: Harness, profileId: string, events: unknown) {
  return h.app.inject({ method: 'POST', url: '/api/profiles/' + profileId + '/events', payload: events as object });
}

export async function getProgress(h: Harness, profileId: string): Promise<Record<string, { state: string; cleanKeys: string[] }>> {
  const r = await h.app.inject({ url: '/api/profiles/' + profileId + '/progress' });
  return r.json();
}
