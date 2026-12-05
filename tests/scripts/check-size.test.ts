import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
// @ts-expect-error 순수 JS 스크립트(타입 선언 없음)
import { entryAssets, LIMIT_BYTES, measure } from '../../scripts/check-size.mjs';

const SCRIPT = resolve('scripts/check-size.mjs');

const HTML = `<!doctype html><html><head>
<script type="module" crossorigin src="/assets/main-a1.js"></script>
<link rel="modulepreload" crossorigin href="/assets/three-b2.js">
<link rel="stylesheet" crossorigin href="/assets/main-c3.css">
<link rel="icon" href="/icon.svg">
<script src="https://cdn.example/x.js"></script>
</head><body></body></html>`;

describe('check-size', () => {
  test('진입 파일 찾기: script·modulepreload·stylesheet만, 아이콘과 바깥 주소는 뺀다', () => {
    expect(entryAssets(HTML)).toEqual(['/assets/main-a1.js', '/assets/three-b2.js', '/assets/main-c3.css']);
  });

  test('한도는 409,600B', () => {
    expect(LIMIT_BYTES).toBe(409_600);
  });

  const mkDist = (js: Buffer) => {
    const dir = mkdtempSync(join(tmpdir(), 'size-'));
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<script type="module" src="/assets/m.js"></script><link rel="stylesheet" href="/assets/m.css">');
    writeFileSync(join(dir, 'assets', 'm.js'), js);
    writeFileSync(join(dir, 'assets', 'm.css'), 'body{margin:0}');
    // probe 진입은 index.html에 없으므로 세지 않는다
    writeFileSync(join(dir, 'assets', 'probe.js'), Buffer.alloc(1_000_000, 7));
    return dir;
  };

  test('합계는 진입 파일 각각의 gzip -9 크기의 합이다', () => {
    const js = Buffer.from('const a = 1;\n'.repeat(500));
    const dir = mkDist(js);
    const { files, total } = measure(dir);
    const expected = gzipSync(js, { level: 9 }).length + gzipSync(Buffer.from('body{margin:0}'), { level: 9 }).length;
    expect(files.map((f: { url: string }) => f.url)).toEqual(['/assets/m.js', '/assets/m.css']);
    expect(total).toBe(expected);
  });

  test('한도 이하면 exit 0, 바이트 수를 출력한다', () => {
    const r = spawnSync(process.execPath, [SCRIPT, mkDist(Buffer.from('x'.repeat(1000)))], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/\d+ B\s+합계/);
  });

  test('한도를 넘으면 exit 1', () => {
    // 압축이 안 되는 난수 바이트 450KB
    const noise = Buffer.alloc(450_000);
    let s = 123456789;
    for (let i = 0; i < noise.length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      noise[i] = s >>> 24;
    }
    const r = spawnSync(process.execPath, [SCRIPT, mkDist(noise)], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('K3 초과');
  });

  test('빌드 결과가 없으면 exit 2', () => {
    const r = spawnSync(process.execPath, [SCRIPT, join(tmpdir(), 'no-such-dist-dir')], { encoding: 'utf8' });
    expect(r.status).toBe(2);
  });
});
