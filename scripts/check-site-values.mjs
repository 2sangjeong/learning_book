#!/usr/bin/env node
// .env.site의 값, 사설 IPv4(10/8, 172.16/12, 192.168/16)와 100.64/10을 파일에서 찾는다.
// 찾으면 파일:줄만 출력하고(값은 가림) exit 1. 읽을 수 없는 입력은 exit 2.
// 인자가 없으면 git 추적 파일과 dist/를 검사한다.
// PROFILES_SEED_FILE이 있는 파일을 가리키면 그 안의 프로필 이름도 같은 방식으로 찾는다(가족 이름은 저장소에 두지 않는다).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ENV_FILE = '.env.site';

const octet = '(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)';
const PRIVATE_IP = new RegExp(
  '(?<![\\d.])(?:' +
    [
      `10(?:\\.${octet}){3}`,
      `172\\.(?:1[6-9]|2\\d|3[01])(?:\\.${octet}){2}`,
      `192\\.168(?:\\.${octet}){2}`,
      `100\\.(?:6[4-9]|[7-9]\\d|1[01]\\d|12[0-7])(?:\\.${octet}){2}`,
    ].join('|') +
    ')(?![\\d]|\\.\\d)',
);

const fail = (msg) => {
  console.error(msg);
  process.exit(2);
};

if (!existsSync(ENV_FILE)) fail(`${ENV_FILE}가 없어 검사할 값을 알 수 없습니다`);

const values = readFileSync(ENV_FILE, 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l !== '' && !l.startsWith('#') && l.includes('='))
  .map((l) => l.slice(l.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2'))
  .filter((v) => v !== '');

const seedFile = process.env.PROFILES_SEED_FILE;
if (seedFile && existsSync(seedFile)) {
  let seed;
  try {
    seed = JSON.parse(readFileSync(seedFile, 'utf8'));
  } catch {
    fail('PROFILES_SEED_FILE을 읽을 수 없습니다(JSON 오류)');
  }
  if (!Array.isArray(seed)) fail('PROFILES_SEED_FILE은 배열이어야 합니다');
  for (const e of seed) {
    if (e && typeof e.name === 'string' && e.name.trim() !== '') values.push(e.name.trim());
  }
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 숫자로만 된 값(포트)은 숫자 경계로, 나머지는 부분 문자열로 찾는다(대소문자 무시).
const valueRes = values.map((v) =>
  /^\d+$/.test(v) ? new RegExp(`(?<!\\d)${v}(?!\\d)`) : new RegExp(escapeRe(v), 'i'),
);

function walk(p) {
  if (!existsSync(p)) return [];
  if (!statSync(p).isDirectory()) return [p];
  return readdirSync(p).flatMap((n) => walk(join(p, n)));
}

function targets() {
  const args = process.argv.slice(2);
  if (args.length > 0) return args;
  const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  return [...tracked, ...walk('dist')];
}

const files = targets().flatMap((p) => {
  if (!existsSync(p)) fail(`읽을 수 없는 경로: ${p}`);
  return walk(p);
});

const hits = [];
for (const file of files) {
  if (file === ENV_FILE) continue;
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (PRIVATE_IP.test(line) || valueRes.some((re) => re.test(line))) hits.push(`${file}:${i + 1}`);
  });
}

if (hits.length > 0) {
  console.log('집 설정값으로 보이는 문자열(값은 가림):');
  for (const h of hits) console.log(h);
  process.exit(1);
}
console.log(`check-site-values: ${files.length}개 파일 통과`);
