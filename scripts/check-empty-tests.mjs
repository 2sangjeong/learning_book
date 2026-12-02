#!/usr/bin/env node
// 본문이 빈 test(...)/it(...)를 찾으면 exit 1. 출력은 파일:줄.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'tests';

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.test\.[cm]?[jt]sx?$/.test(name) ? [p] : [];
  });
}

// 주석을 같은 길이의 공백으로 바꿔 줄 번호를 보존한다.
const blank = (m) => m.replace(/[^\n]/g, ' ');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[^:'"`])\/\/[^\n]*/g, (m, p) => p + blank(m.slice(p.length)));

const EMPTY =
  /\b(?:test|it)(?:\.\w+)?(?:\.each\([^)]*\))?\(\s*(['"`])(?:(?!\1)[^\\\n]|\\.)*\1\s*,\s*(?:async\s*)?(?:function\s*\w*\s*\(\s*\)|\(\s*\)\s*=>)\s*\{\s*\}\s*[,)]/g;

const hits = [];
if (existsSync(ROOT)) {
  for (const file of walk(ROOT)) {
    const src = stripComments(readFileSync(file, 'utf8'));
    for (const m of src.matchAll(EMPTY)) {
      hits.push(`${file}:${src.slice(0, m.index).split('\n').length}`);
    }
  }
}
if (hits.length > 0) {
  console.log('빈 테스트 본문:');
  for (const h of hits) console.log(h);
  process.exit(1);
}
