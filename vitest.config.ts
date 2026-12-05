import { existsSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// 아직 파일이 없는 디렉터리에는 threshold를 걸지 않는다(걸면 빈 글롭이 실패할 수 있다).
const GATED = ['src/logic', 'src/content', 'src/server'];
const hasFiles = (dir: string): boolean =>
  existsSync(dir) && readdirSync(dir, { recursive: true }).some((f) => String(f).endsWith('.ts'));
const thresholds = Object.fromEntries(
  GATED.filter(hasFiles).map((dir) => [`${dir}/**`, { lines: 80, branches: 80 }]),
);

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    coverage: {
      provider: 'v8',
      include: GATED.map((dir) => `${dir}/**/*.ts`),
      thresholds,
    },
  },
});
