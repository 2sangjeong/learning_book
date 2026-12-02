// 개발용 시뮬레이터. 사용: npx tsx scripts/sim.ts read <0..99>
import { readNumber } from '../src/logic/korean.js';

const [, , cmd, ...args] = process.argv;

function usage(): never {
  console.error('사용법: npx tsx scripts/sim.ts read <0..99>');
  process.exit(2);
}

if (cmd === 'read') {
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
