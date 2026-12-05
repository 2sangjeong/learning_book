// 내용 검사 묶음: 스키마·의미 검사 → K5 하네스(전 단계 10,000문제) → quick 내용 재생성. 하나라도 실패하면 exit 1.
// 사용: npx tsx scripts/content-check.ts [내용파일=content/math.json] [--out content/math.quick.json]
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadContentFile } from '../src/content/loader.js';
import { ContentError } from '../src/content/errors.js';
import { makeQuickContent } from './make-quick-content.js';

const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const output = outAt >= 0 ? (args[outAt + 1] ?? '') : 'content/math.quick.json';
const positional = outAt < 0 ? args : args.filter((_, i) => i !== outAt && i !== outAt + 1);
const input = positional[0] ?? 'content/math.json';
if (output === '') {
  console.error('content-check: --out 값이 필요합니다');
  process.exit(1);
}

const fail = (msg: string): never => {
  console.error(msg);
  process.exit(1);
};

let doc;
try {
  doc = loadContentFile(input);
} catch (e) {
  if (e instanceof ContentError) fail(`content-check: 스키마·의미 검사 실패 — ${e.message}`);
  throw e;
}
const stepCount = doc.books.reduce((n, b) => n + b.steps.length, 0);
console.log(`스키마·의미 검사 통과: ${input} (${stepCount}단계)`);

// 부모 vitest 환경이 새지 않게 하고, K5는 검사 중인 파일로 돌린다.
const env: NodeJS.ProcessEnv = { ...process.env, K5_CONTENT_FILE: resolve(input) };
for (const k of Object.keys(env)) if (k.startsWith('VITEST') || k === 'NODE_V8_COVERAGE') delete env[k];
const k5 = spawnSync('npx', ['vitest', 'run', 'tests/logic/k5.property.test.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
if (k5.status !== 0) {
  process.stderr.write(`${k5.stdout}${k5.stderr}`);
  fail('content-check: K5(단계당 10,000문제) 실패');
}
console.log('K5 통과: 단계당 10,000문제 규칙·정답 1개·판정');

writeFileSync(output, `${JSON.stringify(makeQuickContent(doc), null, 2)}\n`);
console.log(`quick 내용 재생성: ${output}`);
