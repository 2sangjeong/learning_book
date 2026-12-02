// 개발용 시뮬레이터. 사용: npx tsx scripts/sim.ts read <0..99> | gen <stepId> --seed N --count K
import { readNumber } from '../src/logic/korean.js';
import { createGenerator } from '../src/logic/generators/index.js';
import { problemKey, type Problem } from '../src/logic/problem.js';
import { createRng } from '../src/logic/rng.js';
import { loadContentFile } from '../src/content/loader.js';

const [, , cmd, ...args] = process.argv;
const contentPath = process.env['CONTENT_FILE'] ?? 'content/math.json';
const ALL_STEPS = loadContentFile(contentPath).books.flatMap((b) => b.steps);

function usage(): never {
  console.error('사용법: npx tsx scripts/sim.ts read <0..99> | gen <stepId> --seed N --count K');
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
    case 'equation':
      return `${problemKey(p)} eq=[${p.eqChoices.map((e) => `${e.a}+${e.b}`).join(',')}] choices=${list(p.choices)}`;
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

if (cmd === 'gen') {
  const step = ALL_STEPS.find((s) => s.id === args[0]);
  if (step === undefined) {
    console.error(`알 수 없는 단계: ${args[0] ?? ''} (${ALL_STEPS.map((s) => s.id).join(', ')})`);
    process.exit(1);
  }
  const gen = createGenerator(step, createRng(flag('--seed', 1)));
  for (let i = 0; i < flag('--count', 5); i++) console.log(describe(gen.next()));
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
