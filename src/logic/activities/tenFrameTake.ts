// ten-frame-take (math.b3.s2): 10칸 틀이 낱개 10개로 가득 차 있다. b개를 강으로 덜어 내며 거꾸로 세고, 몇 개 남았는지 묻는다.
import type { PieceView } from './contract.js';
import { createFrame, FRAME_SIZE } from './frame.js';
import { FRAME_ORIGIN, FRAME_PREFIX, createRiverActivity } from './riverCore.js';

export const tenFrameTake = createRiverActivity({
  type: 'ten-frame-take',
  layout(p) {
    if (p.a !== FRAME_SIZE) throw new Error(`ten-frame-take: 10에서 빼는 문제가 아니다: ${p.a}-${p.b}`);
    return createFrame(FRAME_PREFIX, FRAME_ORIGIN).map((s, i): PieceView => ({ id: `a${i}`, kind: 'unit', slot: s.id, home: { ...s.center }, fixed: false }));
  },
});
