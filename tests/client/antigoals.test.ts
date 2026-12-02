import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { REPO_ROOT } from '../fixtures/paths.js';

const FORBIDDEN = /점수|별점|★|⭐|타이머|연속 정답|score|streak|timer|confetti|땡|✗|❌/i;

function walk(p: string): string[] {
  if (statSync(p).isDirectory()) return readdirSync(p).flatMap((n) => walk(join(p, n)));
  return [p];
}

test('K10 금지어: src/client, content, index.html에 /점수|별점|★|⭐|타이머|연속 정답|score|streak|timer|confetti|땡|✗|❌/i 0건', () => {
  const files = [...walk(join(REPO_ROOT, 'src/client')), ...walk(join(REPO_ROOT, 'content')), join(REPO_ROOT, 'index.html')];
  expect(files.length).toBeGreaterThan(5);
  const hits: string[] = [];
  for (const f of files) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (FORBIDDEN.test(line)) hits.push(`${f.slice(REPO_ROOT.length + 1)}:${i + 1}`);
    });
  }
  expect(hits).toEqual([]);
});

test('K10 금지어 검사 정규식이 실제로 금지어를 잡는다', () => {
  for (const w of ['점수', '별점', '★', '⭐', '타이머', '연속 정답', 'Score', 'streak', 'Timer', 'confetti', '땡', '✗', '❌']) expect(FORBIDDEN.test(w), w).toBe(true);
  expect(FORBIDDEN.test('이어서 하기')).toBe(false);
});
