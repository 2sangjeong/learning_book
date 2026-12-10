// 말풍선 문장 조립 (LLD L3). display는 화면 글자, speech는 읽는 말.
import { pickParticle, readNumber, type ReadMode } from './korean.js';

export interface LineFragment {
  text: string;
  say?: string;
  read?: ReadMode;
  voice: string | null;
  /** 변수 이름. 그 값이 0이면 이 조각을 통째로 건너뛴다(화면·읽기·음성 칸 모두). */
  omitIfZero?: string;
}
export interface RenderedLine {
  display: string;
  speech: string;
  voices: Array<string | null>;
}

const PLACEHOLDER = /^\{([^{}]+)\}$/;
// 조각 맨 앞의 조사 쌍 표기: "은/는 ", "이랑/랑 "
const LEADING_PAIR = /^([가-힣]+\/[가-힣]+)([\s\S]*)$/;

export function renderLine(
  frags: LineFragment[],
  vars: Record<string, number>,
  voiceIndex?: Record<string, string>,
): RenderedLine {
  let display = '';
  let speech = '';
  const voices: Array<string | null> = [];

  for (const frag of frags) {
    if (frag.omitIfZero !== undefined) {
      const gate = vars[frag.omitIfZero];
      if (gate === undefined) throw new Error(`renderLine: 모르는 변수: ${frag.omitIfZero}`);
      if (gate === 0) continue;
    }
    const name = PLACEHOLDER.exec(frag.text)?.[1];
    if (name !== undefined) {
      const value = vars[name];
      if (value === undefined) throw new Error(`renderLine: 모르는 변수: ${name}`);
      if (frag.read === undefined) throw new Error(`renderLine: 숫자 조각에 read가 없다: ${frag.text}`);
      const spoken = readNumber(value, frag.read);
      display += String(value);
      speech += spoken;
      voices.push(voiceIndex?.[spoken] ?? null);
      continue;
    }
    const say = frag.say ?? frag.text;
    const lead = LEADING_PAIR.exec(say);
    const shown = LEADING_PAIR.exec(frag.text); // 글자 맨 앞의 조사 쌍도 화면에 앞 읽는 말에 맞춰 쓴다(삼과 / 이와)
    if ((lead || shown) && speech === '') throw new Error(`renderLine: 조사 쌍 앞에 읽는 말이 없다: ${say}`);
    display += shown ? pickParticle(shown[1] as string, speech) + (shown[2] as string) : frag.text;
    speech += lead ? pickParticle(lead[1] as string, speech) + (lead[2] as string) : say;
    voices.push(frag.voice);
  }
  return { display, speech, voices };
}
