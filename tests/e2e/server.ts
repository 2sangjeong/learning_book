// 시험마다 자기 서버를 새 데이터 폴더로 띄운다(PIN 잠금·진도가 시험끼리 섞이지 않게). 내용 파일은 호출하는 쪽이 정한다.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface App {
  origin: string;
  host: string;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '0.0.0.0', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });
}

/** dist/server를 빈 데이터 폴더로 띄우고 /api/health가 열릴 때까지 기다린다. host를 주지 않으면 루프백. */
export async function startApp(contentFile: string, lan: string | null = null, extraEnv: Record<string, string> = {}): Promise<{ app: App; stop(): void }> {
  const host = lan ?? '127.0.0.1';
  const port = await freePort();
  const dataDir = mkdtempSync(join(tmpdir(), 'mb-e2e-'));
  let log = '';
  const child: ChildProcess = spawn(process.execPath, ['dist/server/main.js'], {
    env: { ...process.env, PORT: String(port), STAGE: 'staging', APP_VERSION: 'e2e', DATA_DIR: dataDir, CONTENT_FILE: contentFile, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (d: Buffer) => (log += d.toString()));
  child.stderr?.on('data', (d: Buffer) => (log += d.toString()));
  const origin = `http://${host}:${port}`;
  const deadline = Date.now() + 20_000;
  for (;;) {
    try {
      if ((await fetch(`${origin}/api/health`)).ok) break;
    } catch {
      // 아직 안 떴다
    }
    if (Date.now() > deadline || child.exitCode !== null) {
      child.kill('SIGTERM');
      rmSync(dataDir, { recursive: true, force: true });
      throw new Error(`시험 서버가 뜨지 않았다: ${log.slice(0, 300)}`);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return {
    app: { origin, host },
    stop: () => {
      child.kill('SIGTERM');
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}
