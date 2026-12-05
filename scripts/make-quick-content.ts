// 실기 점검용: 모든 단계의 requiredCleanSolves를 1로 낮춘 내용을 content/math.quick.json에 쓴다(git 제외).
// 사용: npx tsx scripts/make-quick-content.ts [입력 [출력]]
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadContentFile } from '../src/content/loader.js';
import type { ContentDoc } from '../src/content/types.js';

export function makeQuickContent(doc: ContentDoc): ContentDoc {
  return {
    ...doc,
    books: doc.books.map((b) => ({
      ...b,
      steps: b.steps.map((s) => ({ ...s, mastery: { ...s.mastery, requiredCleanSolves: 1 } })),
    })),
  };
}

/* v8 ignore start -- CLI 진입점 */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input = 'content/math.json', output = 'content/math.quick.json'] = process.argv.slice(2);
  writeFileSync(output, `${JSON.stringify(makeQuickContent(loadContentFile(input)), null, 2)}\n`);
  console.log(`${output} 작성`);
}
/* v8 ignore stop */
