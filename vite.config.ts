import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    chunkSizeWarningLimit: 600, // three(약 535KB, gzip 132KB)가 한 덩어리다. 크기 한도는 npm run check:size가 gzip으로 지킨다.
    // 다중 페이지: 어린이 앱(index.html)과 스테이징 진단용 실기 프로브(probe.html)
    rollupOptions: { input: { main: 'index.html', probe: 'probe.html' } },
  },
});
