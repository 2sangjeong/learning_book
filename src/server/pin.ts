import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, onRequestAsyncHookHandler } from 'fastify';
import type { Db } from './db.js';

export const PIN_FORMAT = /^\d{4}$/;
export const MAX_FAILS = 5;
export const LOCK_MS = 60_000;
export const TOKEN_TTL_MS = 600_000;

const scryptAsync = (pin: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(pin, salt, 32, { N: 16384 }, (err, key) => (err ? reject(err) : resolve(key)));
  });

interface HouseholdRow {
  pin_hash: Buffer;
  pin_salt: Buffer;
  fail_count: number;
  locked_until: number;
}

export interface Pin {
  /** 등록한 경로에서 부모 토큰을 확인한다(onRequest 훅으로 쓴다). */
  requireParent: onRequestAsyncHookHandler;
  /** 저장소에 든 토큰 수(만료됐지만 아직 정리되지 않은 것 포함). 시험용. */
  tokenCount(): number;
}

/** PIN 설정·확인 경로와 부모 토큰 저장소. 잠금 상태는 DB에 있어 재시작·다른 기기로 우회할 수 없다. */
export function registerPin(app: FastifyInstance, db: Db, now: () => number): Pin {
  const tokens = new Map<string, number>(); // token → 만료 시각(ms). 서버를 재시작하면 사라진다.
  // 만료된 토큰은 발급·검사 때마다 지운다(오래 켜 둬도 Map이 자라지 않게).
  const sweep = (t: number): void => {
    for (const [token, exp] of tokens) if (exp < t) tokens.delete(token);
  };
  const getRow = db.prepare('SELECT pin_hash, pin_salt, fail_count, locked_until FROM household WHERE id = 1');
  const insertRow = db.prepare('INSERT OR IGNORE INTO household (id, pin_hash, pin_salt) VALUES (1, ?, ?)');
  const setFails = db.prepare('UPDATE household SET fail_count = ?, locked_until = ? WHERE id = 1');

  const pinOf = (body: unknown): string | null => {
    const pin = (body as { pin?: unknown } | null)?.pin;
    return typeof pin === 'string' && PIN_FORMAT.test(pin) ? pin : null;
  };

  app.get('/api/pin/status', async () => ({ set: getRow.get() !== undefined }));

  app.post('/api/pin/setup', async (req, reply) => {
    const pin = pinOf(req.body);
    if (pin === null) return reply.code(400).send({ error: 'PIN은 숫자 4자리입니다' });
    if (getRow.get() !== undefined) return reply.code(409).send({ error: 'PIN이 이미 설정되어 있습니다' });
    const salt = randomBytes(16);
    // 동시에 두 번 와도 PK 충돌 없이 하나만 성공한다.
    if (insertRow.run(await scryptAsync(pin, salt), salt).changes === 0) {
      return reply.code(409).send({ error: 'PIN이 이미 설정되어 있습니다' });
    }
    return reply.code(201).send({});
  });

  app.post('/api/pin/verify', async (req, reply) => {
    const pin = pinOf(req.body);
    if (pin === null) return reply.code(400).send({ error: 'PIN은 숫자 4자리입니다' });
    const first = getRow.get() as HouseholdRow | undefined;
    if (first === undefined) return reply.code(409).send({ error: 'PIN이 아직 설정되지 않았습니다' });
    if (first.locked_until > now()) return reply.code(423).send({ retryAfterSec: Math.ceil((first.locked_until - now()) / 1000) });
    const ok = timingSafeEqual(await scryptAsync(pin, first.pin_salt), first.pin_hash);
    // scrypt를 기다리는 동안 다른 요청이 상태를 바꿨을 수 있다. 판정은 await 없이 한 번에(동기 트랜잭션) 최신 행으로 한다.
    const decide = db.transaction((): { code: number; body: unknown } => {
      const row = getRow.get() as HouseholdRow;
      const t = now();
      if (row.locked_until > t) return { code: 423, body: { retryAfterSec: Math.ceil((row.locked_until - t) / 1000) } };
      if (ok) {
        setFails.run(0, 0);
        sweep(t);
        const token = randomBytes(32).toString('hex');
        tokens.set(token, t + TOKEN_TTL_MS);
        return { code: 200, body: { token, expiresInSec: TOKEN_TTL_MS / 1000 } };
      }
      const fails = row.fail_count + 1;
      if (fails >= MAX_FAILS) {
        setFails.run(0, t + LOCK_MS);
        return { code: 423, body: { retryAfterSec: LOCK_MS / 1000 } };
      }
      setFails.run(fails, 0);
      return { code: 401, body: { remaining: MAX_FAILS - fails } };
    });
    const r = decide.immediate();
    return reply.code(r.code).send(r.body);
  });

  const requireParent: Pin['requireParent'] = async (req, reply) => {
    const h = req.headers['x-parent-token'];
    const token = typeof h === 'string' ? h : '';
    const t = now();
    sweep(t);
    const exp = tokens.get(token);
    if (exp !== undefined && exp >= t) return;
    return reply.code(403).send({ error: '부모 확인이 필요합니다' });
  };
  return { requireParent, tokenCount: () => tokens.size };
}
