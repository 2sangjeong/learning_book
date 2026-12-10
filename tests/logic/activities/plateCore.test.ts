import { describe, expect, test } from 'vitest';
import type { PieceView, SlotView } from '../../../src/logic/activities/contract.js';
import {
  PLATE_PITCH,
  dropOnPlates,
  fullPlates,
  lockFullPlates,
  plateCenter,
  plateCounts,
  plateOf,
  plateSlots,
  plateView,
  pileHome,
  REF_CENTER,
  refSlots,
} from '../../../src/logic/activities/plateCore.js';

const unit = (id: string, slot: string | null, extra: Partial<PieceView> = {}): PieceView => ({
  id,
  kind: 'unit',
  slot,
  home: pileHome(Number(id.slice(1))),
  fixed: false,
  ...extra,
});

describe('좌표', () => {
  test('접시 i의 중심은 (i × 3.6, 0), 기준 접시는 (−4.2, 0)', () => {
    expect(PLATE_PITCH).toBe(3.6);
    expect(plateCenter(0)).toEqual({ x: 0, y: 0 });
    expect(plateCenter(4)).toEqual({ x: 14.4, y: 0 });
    expect(REF_CENTER).toEqual({ x: -4.2, y: 0 });
  });
  test('더미 자리: i번째 (i % 7, 3 + ⌊i / 7⌋), 28개까지 4줄', () => {
    expect(pileHome(0)).toEqual({ x: 0, y: 3 });
    expect(pileHome(6)).toEqual({ x: 6, y: 3 });
    expect(pileHome(7)).toEqual({ x: 0, y: 4 });
    expect(pileHome(27)).toEqual({ x: 6, y: 6 });
  });
  test('칸 j의 자리: 열 j % 3 − 1, 줄 ⌊j / 3⌋ − 1 (접시 중심 기준), id p{i}s{j}, zone plate:{i}', () => {
    const s = plateSlots(1, 5);
    expect(s.map((x) => x.id)).toEqual(['p1s0', 'p1s1', 'p1s2', 'p1s3', 'p1s4']);
    expect(s.every((x) => x.zone === 'plate:1')).toBe(true);
    expect(s[0]?.center).toEqual({ x: 3.6 - 1, y: -1 });
    expect(s[2]?.center).toEqual({ x: 3.6 + 1, y: -1 });
    expect(s[3]?.center).toEqual({ x: 3.6 - 1, y: 0 });
    expect(plateSlots(0, 9)).toHaveLength(9);
    expect(plateSlots(0, 9)[8]?.center).toEqual({ x: 1, y: 1 });
  });
  test('기준 접시의 칸은 ref{j}, zone plate:ref', () => {
    const s = refSlots(3);
    expect(s.map((x) => x.id)).toEqual(['ref0', 'ref1', 'ref2']);
    expect(s.every((x) => x.zone === 'plate:ref')).toBe(true);
    expect(s[0]?.center).toEqual({ x: -4.2 - 1, y: -1 });
  });
  test('plateOf: 칸 id의 접시 번호(기준 접시·모르는 id는 null)', () => {
    expect(plateOf('p0s0')).toBe(0);
    expect(plateOf('p12s3')).toBe(12);
    expect(plateOf('ref0')).toBeNull();
    expect(plateOf('us3')).toBeNull();
    expect(plateOf(null)).toBeNull();
  });
});

describe('접시 모양', () => {
  test('원판 반지름은 칸들의 가장 먼 중심 + 0.7, 톤은 인자대로', () => {
    const v = plateView('plate:0', plateCenter(0), 4, 'done', true);
    expect(v).toEqual({ id: 'plate:0', center: { x: 0, y: 0 }, radius: Math.SQRT2 + 0.7, tone: 'done', showSlots: true });
  });
});

describe('놓기', () => {
  const slots: SlotView[] = [...plateSlots(0, 2), ...plateSlots(1, 2)];
  test('빈 칸 가까이 놓으면 붙는다(snap)', () => {
    const pieces = [unit('u0', null)];
    const r = dropOnPlates(pieces, slots, 'u0', slots[1]!.center);
    expect(r?.effect).toEqual({ t: 'snap', pieceId: 'u0', slot: 'p0s1' });
    expect(r?.pieces[0]?.slot).toBe('p0s1');
  });
  test('칸 밖에 놓으면 더미 제자리로(return, 칸 비움)', () => {
    const pieces = [unit('u0', 'p0s0')];
    const r = dropOnPlates(pieces, slots, 'u0', { x: 30, y: 30 });
    expect(r?.effect).toEqual({ t: 'return', pieceId: 'u0' });
    expect(r?.pieces[0]?.slot).toBeNull();
  });
  test('다른 접시의 빈 칸으로 옮길 수 있다', () => {
    const pieces = [unit('u0', 'p0s0')];
    const r = dropOnPlates(pieces, slots, 'u0', slots[2]!.center);
    expect(r?.pieces[0]?.slot).toBe('p1s0');
  });
  test('고정 조각과 없는 조각은 null(아무 일도 없다)', () => {
    const pieces = [unit('u0', 'p0s0', { fixed: true })];
    expect(dropOnPlates(pieces, slots, 'u0', slots[1]!.center)).toBeNull();
    expect(dropOnPlates(pieces, slots, 'nope', slots[1]!.center)).toBeNull();
  });
});

describe('센다', () => {
  const pieces: PieceView[] = [
    unit('u0', 'p0s0'),
    unit('u1', 'p0s1'),
    unit('u2', 'p2s0'),
    unit('u3', null),
    { id: 'b0', kind: 'unit', slot: 'ref0', home: { x: 0, y: 0 }, fixed: true },
  ];
  test('plateCounts: 블록이 든 접시의 블록 수 목록(번호순, 빈 접시·기준 접시 제외)', () => {
    expect(plateCounts(pieces)).toEqual([2, 1]);
  });
  test('fullPlates: k개가 찬 접시 번호', () => {
    expect(fullPlates(pieces, 2)).toEqual([0]);
    expect(fullPlates(pieces, 1)).toEqual([2]);
    expect(fullPlates(pieces, 3)).toEqual([]);
  });
  test('lockFullPlates: 찬 접시의 블록만 고정, 덜 찬 접시·더미는 그대로, 바뀐 게 없으면 같은 배열', () => {
    const locked = lockFullPlates(pieces, 2);
    expect(locked.map((p) => p.fixed)).toEqual([true, true, false, false, true]);
    expect(lockFullPlates(locked, 2)).toBe(locked);
  });
});
