// take-away (math.b3.s1): 막대 ⌊a/10⌋개 + 10칸 틀에 낱개 a mod 10개. b개를 강으로 덜어 내며 거꾸로 세고, 몇 개 남았는지 묻는다(받아내림 없음).
import { borrows } from '../problem.js';
import type { PieceView } from './contract.js';
import { FRAME_PREFIX, FRAME_ORIGIN, createRiverActivity } from './riverCore.js';
import { createFrame, rodHome } from './frame.js';

export const takeAway = createRiverActivity({
  type: 'take-away',
  layout(p) {
    if (borrows(p.a, p.b)) throw new Error(`take-away: 받아내림이 없는 문제(낱개 a mod 10 ≥ b)가 아니다: ${p.a}-${p.b}`);
    const frame = createFrame(FRAME_PREFIX, FRAME_ORIGIN);
    const rods: PieceView[] = Array.from({ length: Math.floor(p.a / 10) }, (_, i) => ({ id: `r${i}`, kind: 'rod', slot: null, home: rodHome(i), fixed: true }));
    const units: PieceView[] = frame.slice(0, p.a % 10).map((s, i) => ({ id: `a${i}`, kind: 'unit', slot: s.id, home: { ...s.center }, fixed: false }));
    return [...rods, ...units];
  },
});
