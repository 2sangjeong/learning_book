import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    // 다중 페이지: 어린이 앱(index.html)과 스테이징 진단용 실기 프로브(probe.html)
    rollupOptions: { input: { main: 'index.html', probe: 'probe.html' } },
  },
});
