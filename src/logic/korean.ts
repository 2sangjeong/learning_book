// 숫자 읽기와 조사 선택 (LLD L2). 순수 함수만 둔다.
export type ReadMode = 'native' | 'native-counter' | 'sino';

const NATIVE_ONES = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉'];
// "개" 앞에서 형태가 바뀌는 1–4만 다르다.
const COUNTER_ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
const NATIVE_TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
const SINO_DIGITS = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];

const HANGUL_FIRST = 0xac00;
const HANGUL_LAST = 0xd7a3;

export function readNumber(n: number, mode: ReadMode): string {
  if (!Number.isInteger(n) || n < 0 || n > 99) {
    throw new RangeError(`readNumber: 0..99 정수만 읽을 수 있다: ${n}`);
  }
  if (n === 0) return '영';
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  if (mode === 'sino') {
    const tensWord = tens === 0 ? '' : tens === 1 ? '십' : `${SINO_DIGITS[tens] ?? ''}십`;
    return tensWord + (SINO_DIGITS[ones] ?? '');
  }
  if (mode === 'native-counter' && n === 20) return '스무';
  const onesTable = mode === 'native' ? NATIVE_ONES : COUNTER_ONES;
  return (NATIVE_TENS[tens] ?? '') + (onesTable[ones] ?? '');
}

/** 마지막 한글 음절에 받침이 있는가. 한글이 없으면 false. */
export function hasFinalConsonant(word: string): boolean {
  for (let i = word.length - 1; i >= 0; i--) {
    const code = word.charCodeAt(i);
    if (code >= HANGUL_FIRST && code <= HANGUL_LAST) return (code - HANGUL_FIRST) % 28 !== 0;
  }
  return false;
}

const PAIRS: ReadonlySet<string> = new Set(['이랑/랑', '을/를', '이/가', '은/는', '과/와']);

/** "이/가" 같은 쌍에서 앞 말(실제로 읽는 말)의 받침에 맞는 쪽을 고른다. */
export function pickParticle(pair: string, prevSpoken: string): string {
  if (!PAIRS.has(pair)) throw new Error(`pickParticle: 모르는 조사 쌍: ${pair}`);
  const [withFinal, without] = pair.split('/') as [string, string];
  return hasFinalConsonant(prevSpoken) ? withFinal : without;
}
