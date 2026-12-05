import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** 시험용 목소리 팩. 소리 내용은 아무 바이트다(서버는 소리를 해석하지 않는다). 파일 이름은 바이트 sha256 앞 16자리 + .m4a. */
export interface MadePack {
  dir: string;
  /** speechKey → 파일 이름 */
  clips: Record<string, string>;
}

export function clipName(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex').slice(0, 16) + '.m4a';
}

export function makeVoicePack(
  root: string,
  id: string,
  keys: string[],
  over: Record<string, unknown> = {},
): MadePack {
  const dir = join(root, id);
  mkdirSync(dir, { recursive: true });
  const clips: Record<string, string> = {};
  for (const key of keys) {
    const bytes = Buffer.from('synthetic-bytes:' + key);
    const file = clipName(bytes);
    writeFileSync(join(dir, file), bytes);
    clips[key] = file;
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ id, label: '시험 목소리', clips, ...over }));
  return { dir, clips };
}
