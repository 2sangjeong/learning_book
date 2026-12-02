#!/usr/bin/env node
// K3: index.html 진입이 불러오는 JS+CSS를 gzip -9로 합산해 409,600B(400KB) 이하인지 본다. probe 진입은 세지 않는다.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const LIMIT_BYTES = 409_600;

/** index.html이 처음 불러오는 JS·CSS의 주소(스크립트, modulepreload, stylesheet). 중복은 한 번만. */
export function entryAssets(html) {
  const found = new Set();
  for (const tag of html.match(/<(?:script|link)\b[^>]*>/gi) ?? []) {
    const isScript = /^<script/i.test(tag);
    const rel = /\brel\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? '';
    if (!isScript && !/\b(?:stylesheet|modulepreload)\b/i.test(rel)) continue;
    const url = /\b(?:src|href)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (url === undefined || /^[a-z]+:\/\//i.test(url)) continue;
    if (/\.(?:m?js|css)(?:\?|$)/i.test(url)) found.add(url);
  }
  return [...found];
}

export const gzipBytes = (buf) => gzipSync(buf, { level: 9 }).length;

/** distDir/index.html 진입의 파일별·합계 gzip 크기 */
export function measure(distDir) {
  const html = readFileSync(join(distDir, 'index.html'), 'utf8');
  const files = entryAssets(html).map((url) => {
    const path = join(distDir, url.replace(/^\/+/, '').split(/[?#]/)[0]);
    if (!existsSync(path)) throw new Error(`진입 파일이 없다: ${url}`);
    return { url, bytes: gzipBytes(readFileSync(path)) };
  });
  return { files, total: files.reduce((n, f) => n + f.bytes, 0) };
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dist = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'client');
  if (!existsSync(join(dist, 'index.html'))) {
    console.error(`${dist}/index.html이 없다. 먼저 npm run build를 실행한다.`);
    process.exit(2);
  }
  const { files, total } = measure(dist);
  for (const f of files) console.log(`${String(f.bytes).padStart(9)} B  ${f.url}`);
  console.log(`${String(total).padStart(9)} B  합계 (한도 ${LIMIT_BYTES} B)`);
  if (total > LIMIT_BYTES) {
    console.error('K3 초과: JS+CSS gzip 합계가 한도를 넘었다.');
    process.exit(1);
  }
}
