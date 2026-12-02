/** 아이가 고르는 그림 아이콘. 서버에는 key만 저장한다. */
export const ICONS: ReadonlyArray<{ key: string; glyph: string; label: string }> = [
  { key: 'bear', glyph: '🐻', label: '곰' },
  { key: 'rabbit', glyph: '🐰', label: '토끼' },
  { key: 'cat', glyph: '🐱', label: '고양이' },
  { key: 'dog', glyph: '🐶', label: '강아지' },
  { key: 'fox', glyph: '🦊', label: '여우' },
  { key: 'panda', glyph: '🐼', label: '판다' },
  { key: 'frog', glyph: '🐸', label: '개구리' },
  { key: 'chick', glyph: '🐥', label: '병아리' },
];

export const iconGlyph = (key: string): string => ICONS.find((i) => i.key === key)?.glyph ?? '🙂';

export interface AgeBand {
  key: string;
  label: string;
  defaults: { voice: boolean; interaction: 'drag' | 'tap' };
}
/** 나이대에 따른 기본값(음성·조작 방식). 나중에 설정에서 바꿀 수 있다. */
export const AGE_BANDS: readonly AgeBand[] = [
  { key: 'young', label: '5살 이하', defaults: { voice: true, interaction: 'tap' } },
  { key: 'mid', label: '6~7살', defaults: { voice: true, interaction: 'drag' } },
  { key: 'older', label: '8살 이상', defaults: { voice: false, interaction: 'drag' } },
];
