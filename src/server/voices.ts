// 목소리 팩 읽기(LLD L13). 팩은 저장소 밖(미니 PC의 /voices)에 있고, 서버는 시작할 때 한 번 읽는다.
// 서버는 소리를 해석하지 않는다. 형식(manifest.json, 파일 이름, 파일 존재)만 확인한다.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface VoicePack {
  id: string;
  label: string;
  /** speechKey → 파일 이름 */
  clips: Record<string, string>;
  dir: string;
}

export const VOICE_ID_RE = /^[a-z0-9-]{1,32}$/;
export const CLIP_FILE_RE = /^[0-9a-f]{16}\.m4a$/;
/** 설정 값으로 이미 뜻이 있는 말이라 팩 id로 쓸 수 없다. */
export const RESERVED_VOICES: readonly string[] = ['off', 'device'];
const MAX_LABEL = 20;

const isObject = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const isFile = (p: string): boolean => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};

const hashName = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 16) + '.m4a';

export interface PackCheck {
  /** 오류가 없을 때만 있다 */
  pack?: VoicePack;
  /** 사람이 읽는 오류 목록(전부 모은다) */
  errors: string[];
}

export interface CheckOptions {
  /** true면 파일 이름이 바이트 sha256 앞 16자리(+.m4a)와 같은지도 본다(배포 도구용. 서버는 시작할 때 계산하지 않는다). */
  verifyHash?: boolean;
}

/** 팩 폴더 하나를 L13 규칙으로 검사한다. voice-check 스크립트와 서버가 같이 쓴다. */
export function checkVoicePack(dir: string, opts: CheckOptions = {}): PackCheck {
  const fail = (...errors: string[]): PackCheck => ({ errors });
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return fail('폴더가 없습니다');
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  } catch (e) {
    return fail('manifest.json을 읽을 수 없습니다: ' + (e instanceof Error ? e.message : String(e)));
  }
  if (!isObject(raw)) return fail('manifest.json은 객체여야 합니다');

  const errors: string[] = [];
  const folder = dir.replace(/\/+$/, '').split('/').pop() ?? '';
  const { id, label, model, createdAt, clips } = raw;
  if (typeof id !== 'string' || !VOICE_ID_RE.test(id)) errors.push('id는 /^[a-z0-9-]{1,32}$/ 형식이어야 합니다');
  else if (RESERVED_VOICES.includes(id)) errors.push(`id ${id}는 쓸 수 없습니다(예약어)`);
  else if (id !== folder) errors.push(`id(${id})가 폴더 이름(${folder})과 다릅니다`);
  if (typeof label !== 'string' || label.length < 1 || label.length > MAX_LABEL) errors.push(`label은 1~${MAX_LABEL}자 문자열이어야 합니다`);
  if (model !== undefined && typeof model !== 'string') errors.push('model은 문자열이어야 합니다');
  if (createdAt !== undefined && typeof createdAt !== 'string') errors.push('createdAt은 문자열이어야 합니다');
  const good: Record<string, string> = {};
  if (!isObject(clips)) errors.push('clips는 {문장: 파일} 객체여야 합니다');
  else {
    for (const [key, file] of Object.entries(clips)) {
      if (key === '') errors.push('clips에 빈 키가 있습니다');
      else if (typeof file !== 'string' || !CLIP_FILE_RE.test(file)) errors.push(`clips["${key}"]의 파일 이름 형식이 틀립니다`);
      else if (!isFile(join(dir, file))) errors.push(`clips["${key}"]의 파일이 없습니다: ${file}`);
      else if (opts.verifyHash === true && hashName(join(dir, file)) !== file) errors.push(`clips["${key}"]의 파일 이름이 내용의 sha256 앞 16자리와 다릅니다: ${file}`);
      else good[key] = file;
    }
  }
  if (errors.length > 0) return { errors };
  return { pack: { id: id as string, label: label as string, clips: good, dir }, errors: [] };
}

/** dir 아래 팩 폴더를 모두 읽는다. 폴더가 없으면 []. 형식이 틀린 팩은 로그를 남기고 건너뛴다(서버는 뜬다). */
export function loadVoicePacks(dir: string, log: (msg: string) => void): VoicePack[] {
  if (!existsSync(dir)) return [];
  const packs: VoicePack[] = [];
  const names = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.')) // .tmp-*, .prev-* 는 배포 도구가 쓰는 임시 폴더
    .map((e) => e.name)
    .sort();
  for (const name of names) {
    const r = checkVoicePack(join(dir, name));
    if (r.pack === undefined) log(`목소리 팩 ${name} 건너뜀: ${r.errors.join('; ')}`);
    else packs.push(r.pack);
  }
  return packs;
}
