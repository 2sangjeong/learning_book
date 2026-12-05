import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { CLIP_FILE_RE, type VoicePack } from '../voices.js';

/** 설치된 목소리 팩을 내준다(시작 때 읽은 목록 그대로). 소리 파일은 부모 목소리라 브라우저 공용 캐시에 남기지 않는다(private). */
export function registerVoiceRoutes(app: FastifyInstance, packs: readonly VoicePack[]): void {
  const byId = new Map(packs.map((p) => [p.id, p]));
  const clipSets = new Map(packs.map((p) => [p.id, new Set(Object.values(p.clips))]));
  const notFound = (reply: { code(n: number): { send(b: unknown): unknown } }) => reply.code(404).send({ error: '찾을 수 없습니다' });

  app.get('/api/voices', async () => packs.map((p) => ({ id: p.id, label: p.label, clipCount: Object.keys(p.clips).length })));

  app.get<{ Params: { id: string } }>('/api/voices/:id/index', async (req, reply) => {
    const pack = byId.get(req.params.id);
    if (pack === undefined) return notFound(reply);
    reply.header('cache-control', 'private, no-cache');
    return { id: pack.id, clips: pack.clips };
  });

  app.get<{ Params: { id: string; file: string } }>('/api/voices/:id/clips/:file', async (req, reply) => {
    const pack = byId.get(req.params.id);
    const { file } = req.params;
    // 형식이 맞고 목록에 있는 이름만 연다(경로 문자가 들어갈 틈이 없다).
    if (pack === undefined || !CLIP_FILE_RE.test(file) || clipSets.get(pack.id)?.has(file) !== true) return notFound(reply);
    let bytes: Buffer;
    try {
      bytes = await readFile(join(pack.dir, file));
    } catch {
      return notFound(reply); // 시작 뒤에 파일이 지워진 경우
    }
    reply.header('content-type', 'audio/mp4');
    reply.header('cache-control', 'private, max-age=31536000, immutable');
    return reply.send(bytes);
  });
}
