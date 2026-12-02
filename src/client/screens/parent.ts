import { button, clear, h } from '../dom.js';
import { SUMMARY_COLUMNS, summaryRows } from '../summaryModel.js';
import type { Ctx, Screen } from './context.js';

/** 부모 보기(PIN 뒤). 아이·단계별 시도 수, 같이 세기 횟수, 평균 소요 시간, 완료일, 부모 확인 기록(시각·기기)을 표로 보여 준다. */
export function parentScreen(ctx: Ctx): Screen {
  let alive = true;
  clear(ctx.root);
  const body = h('div', { class: 'parent-body' }, h('p', { text: '불러오는 중' }));
  ctx.root.append(
    h('main', { class: 'screen scroll', attrs: { 'data-screen': 'parent' } },
      h('header', { class: 'top-bar' }, button('← 돌아가기', () => ctx.go({ name: 'profiles' }), 'back-button'), h('h1', { text: '부모 보기' })),
      body,
    ),
  );
  void (async () => {
    try {
      const rows = await ctx.withParent((t) => ctx.api.summary(t));
      if (!alive || rows === null) return;
      const title = new Map(ctx.content.books.flatMap((b) => b.steps).map((s) => [s.id, s.title]));
      const name = new Map(ctx.profiles.map((p) => [p.id, p.name]));
      clear(body);
      if (rows.length === 0) body.append(h('p', { text: '아직 기록이 없어요' }));
      else {
        const table = h('table', { class: 'summary' },
          h('thead', {}, h('tr', {}, ...SUMMARY_COLUMNS.map((t) => h('th', { text: t })))),
        );
        const tb = h('tbody');
        for (const cells of summaryRows(rows, title, name)) {
          const log = cells.pop() as string[];
          tb.append(
            h('tr', { attrs: { 'data-testid': 'summary-row' } },
              ...(cells as string[]).map((t) => h('td', { text: t })),
              h('td', { class: 'log' }, ...log.map((t) => h('div', { text: t }))),
            ),
          );
        }
        table.append(tb);
        body.append(table);
      }
    } catch (e) {
      ctx.fail(e, () => ctx.go({ name: 'parent' }));
    }
  })();
  return {
    unmount: () => {
      alive = false;
    },
  };
}
