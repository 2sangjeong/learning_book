import type { FastifyInstance } from 'fastify';
import type { ContentDoc } from '../../content/types.js';

/** 시작 때 한 번 검증해 메모리에 올린 내용 문서를 그대로 돌려준다. */
export function registerContentRoute(app: FastifyInstance, content: ContentDoc): void {
  app.get('/api/content', async () => content);
}
