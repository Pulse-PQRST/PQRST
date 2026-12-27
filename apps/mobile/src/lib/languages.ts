// 학습 언어와 난이도 목록 — 고를 수 있는 것과 화면에 보이는 이름
import { t } from '@/i18n';

// 0-1 학습 언어 (Figma: 영·서·일·중에 프랑스어를 더함). short = 홈 우상단 언어 칩
// flag: MVP는 언어마다 하나로 고정 (영어 🇺🇸 · 스페인어 🇪🇸 · 프랑스어 🇫🇷)
export const LANGUAGES: { code: string; label: string; native: string; short: string; flag: string }[] = [
  { code: 'en', label: t.lang.names.en, native: 'English', short: 'EN', flag: '🇺🇸' },
  { code: 'es', label: t.lang.names.es, native: 'Español', short: 'ES', flag: '🇪🇸' },
  { code: 'fr', label: t.lang.names.fr, native: 'Français', short: 'FR', flag: '🇫🇷' },
  { code: 'ja', label: t.lang.names.ja, native: '日本語', short: 'JA', flag: '🇯🇵' },
  { code: 'zh', label: t.lang.names.zh, native: '中文', short: 'ZH', flag: '🇨🇳' },
];

// 0-2 레벨 — 화면에는 4단계 + '잘 모르겠어요'(→ A1에서 시작 + 적응형). DB는 CEFR 코드 그대로
export const LEVELS: { code: string; label: string; sub: string }[] = [
  { code: 'A1', ...t.lang.levels.A1 },
  { code: 'A2', ...t.lang.levels.A2 },
  { code: 'B1', ...t.lang.levels.B1 },
  { code: 'B2', ...t.lang.levels.B2 },
];
export const LEVEL_UNKNOWN = { code: 'unknown', ...t.lang.levelUnknown };

export function levelLabel(code: string): string {
  if (code === 'C1' || code === 'C2') return t.lang.levelAdvanced;
  return LEVELS.find((l) => l.code === code)?.label ?? code;
}

export function languageOf(code: string | null | undefined) {
  return LANGUAGES.find((l) => l.code === code);
}

/** 학습 언어 코드 목록 (설정에서 정한 순서) + 지금 언어 (목록이 비어 있으면 지금 언어 하나) */
export function learningLangs(languages: { lang: string }[], current: string | null): string[] {
  const list = languages.map((x) => x.lang).filter((c) => LANGUAGES.some((l) => l.code === c));
  if (current && !list.includes(current)) list.unshift(current);
  return list;
}
