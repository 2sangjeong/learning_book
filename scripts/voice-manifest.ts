// 목소리 문장 목록을 JSON으로 만든다(LLD L12).
// 사용: npm run voice:manifest -- [--content <json>] [--out <파일>]   (--out이 없으면 표준출력, 종류별 개수는 표준오류)
import { writeFileSync } from 'node:fs';
import { loadContentFile } from '../src/content/loader.js';
import { buildManifest } from '../src/logic/voice.js';

function option(args: string[], name: string): string | undefined {
  const at = args.indexOf(name);
  if (at < 0) return undefined;
  const value = args[at + 1];
  if (value === undefined || value.startsWith('--')) {
    console.error(`voice-manifest: ${name} 값이 필요합니다`);
    process.exit(1);
  }
  return value;
}

const args = process.argv.slice(2);
const manifest = buildManifest(loadContentFile(option(args, '--content') ?? 'content/math.json'));
const json = `${JSON.stringify(manifest, null, 2)}\n`;
const out = option(args, '--out');
if (out === undefined) process.stdout.write(json);
else writeFileSync(out, json);

const count = (kind: string): number => manifest.entries.filter((e) => e.kind === kind).length;
console.error(`voice-manifest: 문장 ${count('sentence')}개, 낱말 ${count('word')}개 (내용 버전 ${manifest.contentVersion})`);
