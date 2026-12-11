// 개발용 시뮬레이터. 사용: npx tsx scripts/sim.ts read <0..99> | gen <stepId> --seed N --count K | play <stepId> --seed N [--path correct|wrong|both] | progress [--content F] [--solves "stepId:problemKey,..."] [--interaction drag|tap]
import { readNumber } from '../src/logic/korean.js';
import { createGenerator } from '../src/logic/generators/index.js';
import { problemKey, type Answer, type Problem } from '../src/logic/problem.js';
import { createRng } from '../src/logic/rng.js';
import { activities, type Action, type BaseState } from '../src/logic/activities/index.js';
import { skipGroupOf } from '../src/logic/activities/skipCount.js';
import { loadContentFile } from '../src/content/loader.js';
import { applySolve, computeUnlocks, type ProgressMap } from '../src/logic/mastery.js';

const [, , cmd, ...args] = process.argv;
const contentPath = process.env['CONTENT_FILE'] ?? 'content/math.json';
const ALL_STEPS = loadContentFile(contentPath).books.flatMap((b) => b.steps);

function usage(): never {
  console.error('사용법: npx tsx scripts/sim.ts read <0..99> | gen <stepId> --seed N --count K | play <stepId> --seed N [--path correct|wrong|both]');
  process.exit(2);
}

function describe(p: Problem): string {
  const list = (xs?: number[]): string => `[${(xs ?? []).join(',')}]`;
  switch (p.kind) {
    case 'compare':
    case 'build':
      return problemKey(p);
    case 'bundle':
      return `${problemKey(p)} tens=${list(p.tensChoices)} ones=${list(p.onesChoices)}`;
    case 'add':
      return p.tensChoices
        ? `${problemKey(p)} choices=${list(p.choices)} tens=${list(p.tensChoices)} ones=${list(p.onesChoices)}`
        : `${problemKey(p)} choices=${list(p.choices)}`;
    case 'sub':
      return p.tensChoices
        ? `${problemKey(p)} choices=${list(p.choices)} tens=${list(p.tensChoices)} ones=${list(p.onesChoices)}`
        : `${problemKey(p)} choices=${list(p.choices)}`;
    case 'groups':
      return `${problemKey(p)} n=${p.n} answer=${p.answer} choices=${list(p.choices)}`;
    case 'equation':
      // 곱하기(4권 5단계)는 식 카드 대신 "□개씩 □묶음" 두 줄 카드(M8.1 §1.3)
      if (p.eachChoices !== undefined && p.groupChoices !== undefined) return `${problemKey(p)} each=${list(p.eachChoices)} groups=${list(p.groupChoices)} choices=${list(p.choices)}`;
      return `${problemKey(p)} eq=[${p.eqChoices.map((e) => `${e.a}${e.op ?? '+'}${e.b}`).join(',')}] choices=${list(p.choices)}`;
    default:
      return `${problemKey(p)} choices=${list(p.choices)}`;
  }
}

function flag(name: string, fallback: number): number {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const v = args[i + 1];
  if (v === undefined || !/^\d+$/.test(v)) usage();
  return Number(v);
}

function fmtEffects(s: BaseState): string {
  return s.effects.length === 0 ? '-' : s.effects.map((e) => JSON.stringify(e)).join(' ');
}

/** 정답(또는 일부러 틀린 답). add·sub·count·picture는 숫자(자리별 선택지가 있는 add·sub는 막대·낱개 수), compare는 쪽, bundle은 막대·낱개 수(만들기는 끌어 놓아 만든다). 아직 지원하지 않는 문제 종류는 null. */
function answerOf(p: Problem, wrong: boolean): Answer | null {
  switch (p.kind) {
    case 'add':
      if (p.tensChoices !== undefined) {
        const tens = Math.floor(p.sum / 10);
        return { tens: wrong ? (p.tensChoices.find((c) => c !== tens) ?? tens + 1) : tens, ones: p.sum % 10 };
      }
      return wrong ? (p.choices.find((c) => c !== p.sum) ?? p.sum + 1) : p.sum;
    case 'sub':
      if (p.tensChoices !== undefined) {
        const tens = Math.floor(p.diff / 10);
        return { tens: wrong ? (p.tensChoices.find((c) => c !== tens) ?? tens + 1) : tens, ones: p.diff % 10 };
      }
      return wrong ? (p.choices.find((c) => c !== p.diff) ?? p.diff + 1) : p.diff;
    case 'fill':
      return wrong ? (p.choices.find((c) => c !== p.answer) ?? p.answer + 1) : p.answer;
    case 'bundle':
      return wrong ? { tens: p.tensChoices.find((c) => c !== p.tens) ?? p.tens + 1, ones: p.ones } : { tens: p.tens, ones: p.ones };
    case 'count':
    case 'picture':
      return wrong ? (p.choices.find((c) => c !== p.n) ?? p.n + 1) : p.n;
    case 'groups':
      return wrong ? (p.choices.find((c) => c !== p.answer) ?? p.answer + 1) : p.answer;
    case 'compare': {
      const right = p.left > p.right ? 'left' : 'right';
      return wrong ? (right === 'left' ? 'right' : 'left') : right;
    }
    default:
      return null;
  }
}

// 정답 경로: 낱개를 빈 칸에 끌어 놓고(비교·그림은 바로, 만들기는 막대·낱개를 놓고 다 했어요) 정답을 고른다. 오답 경로: 먼저 틀린 답을 고르고, 같이 세기 뒤 정답을 고른다.
function playPath(step: (typeof ALL_STEPS)[number], seed: number, wrong: boolean): void {
  const def = activities[step.activity];
  if (def === undefined) {
    console.error(`아직 구현되지 않은 활동: ${step.activity}`);
    process.exit(1);
  }
  const problem = createGenerator(step, createRng(seed)).next();
  let s: BaseState = def.init(problem, { interaction: 'drag' });
  console.log(`== ${wrong ? '오답' : '정답'} 경로: ${describe(problem)}`);
  const log = (what: string): void => console.log(`phase=${s.phase} ${what} effects: ${fmtEffects(s)}`);
  const step1 = (a: Action): void => {
    s = def.reduce(s, a);
    log(a.t === 'drop' || a.t === 'tap' ? `${a.t} ${a.pieceId}` : a.t === 'answer' ? `answer ${JSON.stringify(a.value)}` : a.t);
    if (s.phase !== 'feedback' && s.phase !== 'done') s = def.reduce(s, { t: 'effectsConsumed' }); // 뷰가 재생한 것으로 간주
  };
  log('init');
  s = def.reduce(s, { t: 'effectsConsumed' });
  if (problem.kind === 'build') {
    // 만들기: 공급대에서 막대·낱개를 칸에 끌어 놓고 "다 했어요". 오답 경로는 낱개를 하나 더 놓아 보고, 같이 센 뒤 매트 밖으로 빼서 고친다.
    const put = (kind: 'rod' | 'unit', slotId: string): void => {
      const piece = def.pieces(s).find((p) => p.kind === kind && p.slot === null && !p.fixed);
      const slot = def.slots(s).find((c) => c.id === slotId);
      if (piece === undefined || slot === undefined) throw new Error(`놓을 곳이 없다: ${kind} ${slotId}`);
      step1({ t: 'drop', pieceId: piece.id, at: slot.center });
    };
    const rods = Math.floor(problem.n / 10);
    const ones = problem.n % 10;
    for (let i = 0; i < rods; i++) put('rod', `rs${i}`);
    for (let i = 0; i < ones + (wrong ? 1 : 0); i++) put('unit', `us${i}`);
    step1({ t: 'submit' });
    if (wrong) {
      step1({ t: 'helpDone' });
      const extra = def.pieces(s).find((p) => p.kind === 'unit' && p.slot === `us${ones}`);
      if (extra !== undefined) step1({ t: 'drop', pieceId: extra.id, at: { x: 99, y: 99 } }); // 매트 밖: 공급대로 돌아간다
      step1({ t: 'submit' });
    }
  } else if (problem.kind === 'equation') {
    // 그림 → 식: 식 카드를 고르고(오답 경로는 먼저 틀린 식·같이 세기), 이어서 합 카드를 고른다(오답 경로는 틀린 합·같이 세기 뒤 정답).
    const opPart = problem.op === undefined ? {} : ({ op: problem.op } as const); // 빼기·곱하기 식 카드의 답은 op를 싣는다(1·2권은 {a, b} 그대로)
    const bad = problem.eqChoices.find((e) => e.a !== problem.a || e.b !== problem.b || (e.op ?? '+') !== (problem.op ?? '+')) ?? { a: problem.a + 1, b: problem.b, ...opPart };
    if (wrong) {
      step1({ t: 'answer', value: bad });
      step1({ t: 'helpDone' });
    }
    step1({ t: 'answer', value: { a: problem.a, b: problem.b, ...opPart } });
    if (wrong) {
      step1({ t: 'answer', value: problem.choices.find((c) => c !== problem.sum) ?? problem.sum + 1 });
      step1({ t: 'helpDone' });
    }
    step1({ t: 'answer', value: problem.sum });
  } else {
    if (step.activity === 'skip-count' && problem.kind === 'groups') {
      // 뛰어 세기: 접시(막대)의 블록을 눌러 센다. 오답 경로는 거꾸로 누르고, 센 접시를 한 번 더 눌러 본다(아무 일도 없다).
      const order = Array.from({ length: problem.m }, (_, g) => g);
      if (wrong) order.reverse();
      for (const g of order) {
        const piece = def.pieces(s).find((p) => skipGroupOf(p.id) === g);
        if (piece === undefined) throw new Error(`누를 묶음이 없다: ${g}`);
        step1({ t: 'tap', pieceId: piece.id });
        if (wrong && g === order[0]) step1({ t: 'tap', pieceId: piece.id });
      }
    }
    if (step.activity === 'build-groups' && problem.kind === 'groups') {
      // 몇씩 몇 묶음: 접시 m개에 k개씩 담고 다 했어요. 오답 경로는 마지막 접시를 한 개 모자라게 담아 보고, 같이 센 뒤 채운다.
      const put = (plate: number, cell: number): void => {
        const piece = def.pieces(s).find((p) => p.slot === null);
        const slot = def.slots(s).find((c) => c.id === `p${plate}s${cell}`);
        if (piece === undefined || slot === undefined) throw new Error(`놓을 곳이 없다: p${plate}s${cell}`);
        step1({ t: 'drop', pieceId: piece.id, at: slot.center });
      };
      for (let i = 0; i < problem.m; i++) for (let j = 0; j < problem.k - (wrong && i === problem.m - 1 ? 1 : 0); j++) put(i, j);
      step1({ t: 'submit' });
      if (wrong) {
        step1({ t: 'helpDone' });
        put(problem.m - 1, problem.k - 1);
        step1({ t: 'submit' });
      }
    }
    let tapped = false;
    while (s.phase === 'manipulate') {
      // 강 활동(sub)은 틀의 낱개(끝에서부터)를 빈 강 칸으로 끌어 덜어 낸다. 낱개가 모자라면(막대 풀어 빼기) 막대를 한 번 눌러 푼다. 그 밖의 활동은 공급대의 낱개를 빈 칸에 놓는다.
      const river = problem.kind === 'sub';
      const piece = river
        ? def.pieces(s).findLast((p) => !p.fixed && p.kind === 'unit' && p.slot !== null && !p.slot.startsWith('rv'))
        : def.pieces(s).find((p) => !p.fixed && p.slot === null);
      if (piece === undefined && river && !tapped) {
        const rod = def.pieces(s).find((p) => p.kind === 'rod');
        if (rod !== undefined) {
          tapped = true;
          step1({ t: 'tap', pieceId: rod.id });
          continue;
        }
      }
      const used = new Set(def.pieces(s).flatMap((p) => (p.slot === null ? [] : [p.slot])));
      const slot = def.slots(s).find((c) => !used.has(c.id) && (!river || c.zone === 'river'));
      if (piece === undefined || slot === undefined) break;
      step1({ t: 'drop', pieceId: piece.id, at: slot.center });
    }
    const right = answerOf(problem, false);
    const bad = answerOf(problem, true);
    if (right === null || bad === null || s.phase !== 'ask') {
      console.error(`이 활동의 자동 진행은 ${problem.kind} 문제를 아직 지원하지 않는다`);
      process.exit(1);
    }
    if (wrong) {
      step1({ t: 'answer', value: bad });
      step1({ t: 'helpDone' });
    }
    step1({ t: 'answer', value: right });
  }
  step1({ t: 'effectsConsumed' });
  console.log(`result clean=${String(s.result?.clean)}`);
}

function play(): void {
  const step = ALL_STEPS.find((s) => s.id === args[0]);
  if (step === undefined) {
    console.error(`알 수 없는 단계: ${args[0] ?? ''}`);
    process.exit(1);
  }
  const seed = flag('--seed', 1);
  const pi = args.indexOf('--path');
  const path = pi < 0 ? 'both' : args[pi + 1];
  if (path !== 'correct' && path !== 'wrong' && path !== 'both') usage();
  if (path !== 'wrong') playPath(step, seed, false);
  if (path !== 'correct') playPath(step, seed, true);
}

function argOf(name: string): string | undefined {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args[i + 1];
}

/** 진도 표: --solves "단계id:문제키,..."(clean 풀이로 센다). 문제키에 쉼표가 있으면(compare:3,7) 다음 항목이 단계 id로 시작할 때만 나눈다. */
function progress(): void {
  const content = loadContentFile(argOf('--content') ?? contentPath);
  const interaction = argOf('--interaction') ?? 'drag';
  if (interaction !== 'drag' && interaction !== 'tap') usage();
  const steps = new Map(content.books.flatMap((b) => b.steps).map((s) => [s.id, s]));
  let map: ProgressMap = computeUnlocks(content, {}, interaction);
  for (const item of (argOf('--solves') ?? '').split(/,(?=[^,:]+\.[^,:]*:)/).filter((x) => x !== '')) {
    const at = item.indexOf(':');
    const id = item.slice(0, at);
    const step = steps.get(id);
    const cur = map[id];
    if (at < 0 || step === undefined || cur === undefined) {
      console.error(`알 수 없는 풀이: ${item}`);
      process.exit(1);
    }
    map = computeUnlocks(content, { ...map, [id]: applySolve(cur, step, { problemKey: item.slice(at + 1), clean: true, ts: 'sim' }) }, interaction);
  }
  console.log(`interaction=${interaction}`);
  console.log('stepId       state            clean');
  for (const s of steps.values()) {
    const p = map[s.id];
    console.log(`${s.id.padEnd(12)} ${(p?.state ?? '-').padEnd(16)} ${p?.cleanKeys.length ?? 0}/${s.mastery.requiredCleanSolves}`);
  }
}

if (cmd === 'gen') {
  const step = ALL_STEPS.find((s) => s.id === args[0]);
  if (step === undefined) {
    console.error(`알 수 없는 단계: ${args[0] ?? ''} (${ALL_STEPS.map((s) => s.id).join(', ')})`);
    process.exit(1);
  }
  const gen = createGenerator(step, createRng(flag('--seed', 1)));
  for (let i = 0; i < flag('--count', 5); i++) console.log(describe(gen.next()));
} else if (cmd === 'play') {
  play();
} else if (cmd === 'progress') {
  progress();
} else if (cmd === 'read') {
  const raw = args[0];
  if (raw === undefined || !/^\d+$/.test(raw)) usage();
  const n = Number(raw);
  try {
    console.log(
      `native=${readNumber(n, 'native')} counter=${readNumber(n, 'native-counter')} sino=${readNumber(n, 'sino')}`,
    );
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
} else {
  usage();
}
