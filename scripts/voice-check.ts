// 목소리 팩이 형식(L13)에 맞는지, 문장 목록(L12)에서 빠진 키가 있는지 본다.
// 사용: npm run voice:check -- --pack <폴더> [--content <json>] [--strict] [--verify-hash]
//   --verify-hash: 파일 이름이 바이트 sha256 앞 16자리와 같은지도 본다(운영 반영 전 검사)
//   exit 1: 팩 형식 오류, 또는 --strict인데 빠진 키가 있음   exit 2: 인자 오류
//   빠진 키는 개수와 키를 출력한다(없는 클립은 앱이 기기 음성으로 대신 말한다).
import { loadContentFile } from '../src/content/loader.js';
import { buildManifest } from '../src/logic/voice.js';
import { checkVoicePack } from '../src/server/voices.js';

function usage(why: string): never {
  console.error(`voice-check: ${why}\n사용: npm run voice:check -- --pack <폴더> [--content <json>] [--strict] [--verify-hash]`);
  process.exit(2);
}

function option(args: string[], name: string): string | undefined {
  const at = args.indexOf(name);
  if (at < 0) return undefined;
  const value = args[at + 1];
  if (value === undefined || value.startsWith('--')) usage(`${name} 값이 필요합니다`);
  return value;
}

const args = process.argv.slice(2);
const known = new Set(['--pack', '--content', '--strict', '--verify-hash']);
const stray = args.find((a, i) => a.startsWith('--') && !known.has(a) && args[i - 1] !== '--pack' && args[i - 1] !== '--content');
if (stray !== undefined) usage(`모르는 옵션 ${stray}`);
const packDir = option(args, '--pack');
if (packDir === undefined) usage('--pack 이 필요합니다');
const strict = args.includes('--strict');

const checked = checkVoicePack(packDir, { verifyHash: args.includes('--verify-hash') });
if (checked.pack === undefined) {
  console.error(`voice-check: 팩 형식 오류 ${checked.errors.length}건 (${packDir})`);
  for (const e of checked.errors) console.error(`  - ${e}`);
  process.exit(1);
}

const manifest = buildManifest(loadContentFile(option(args, '--content') ?? 'content/math.json'));
const have = new Set(Object.keys(checked.pack.clips));
const missing = manifest.entries.filter((e) => !have.has(e.key)).map((e) => e.key);
console.log(`voice-check: 팩 ${checked.pack.id} 형식 통과, 클립 ${have.size}개, 목록 ${manifest.entries.length}개 중 빠진 키 ${missing.length}개`);
for (const key of missing) console.log(`  빠짐: ${key}`);
if (strict && missing.length > 0) process.exit(1);
