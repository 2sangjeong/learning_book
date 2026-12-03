// 시험용 합성음 목소리 팩. 사인파 톤만 쓴다(실제 목소리는 어디에도 쓰지 않는다). 문장마다 주파수가 달라 파일 바이트가 모두 다르다.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clipName } from '../fixtures/voicePack.js';

export interface TonePack {
  /** VOICES_DIR로 줄 폴더 */
  root: string;
  id: string;
  label: string;
  /** speechKey → 파일 이름 */
  clips: Record<string, string>;
}

function ffmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'ignore' });
    p.once('error', reject);
    p.once('exit', (code) => (code === 0 ? resolve() : reject(new Error('ffmpeg 실패 ' + code))));
  });
}

export async function makeTonePack(root: string, id: string, label: string, keys: string[]): Promise<TonePack> {
  const dir = join(root, id);
  mkdirSync(dir, { recursive: true });
  const clips: Record<string, string> = {};
  const tmp = (i: number): string => join(dir, `.tone-${i}.m4a`);
  const make = async (key: string, i: number): Promise<void> => {
    const freq = 300 + i * 7; // 문장마다 다른 톤
    await ffmpeg(['-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=0.15`, '-c:a', 'aac', '-b:a', '32k', '-metadata', `comment=${i}`, tmp(i)]);
    const bytes = readFileSync(tmp(i));
    const file = clipName(bytes);
    renameSync(tmp(i), join(dir, file));
    clips[key] = file;
  };
  for (let from = 0; from < keys.length; from += 8) {
    await Promise.all(keys.slice(from, from + 8).map((k, j) => make(k, from + j)));
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ id, label, model: 'sine-test', clips }));
  return { root, id, label, clips };
}

export const removePack = (root: string): void => rmSync(root, { recursive: true, force: true });
