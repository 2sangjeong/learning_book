// 실기 프로브용 최소 서비스 워커: 등록이 되는지만 본다. 캐시도 가로채기도 하지 않는다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
