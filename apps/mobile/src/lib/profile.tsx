// profiles 행 (학습 언어·레벨·자동 저장·알림 설정·streak) — 앱 전체에서 같이 쓴다
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';

import { supabase } from './supabase';

export interface NotificationSettings {
  enabled: boolean;
  skipped: boolean;
  study_time: string | null; // "HH:MM", null이면 최근 학습 시간으로 계산 (schema.md D6)
  nudge_time: string; // 재촉 알림 "21:00"
  quiet: [string, string]; // MVP 고정 ["23:00","08:00"]
}

export interface Profile {
  id: string;
  native_lang: string;
  target_lang: string | null;
  level: string;
  auto_save: boolean;
  notification_settings: NotificationSettings;
  timezone: string;
  streak_days: number;
  freeze_available: number;
  last_study_date: string | null;
  onboarded_at: string | null;
}

type ProfileState =
  { status: 'loading' } | { status: 'ready'; profile: Profile } | { status: 'error'; message: string };

const Ctx = createContext<{
  state: ProfileState;
  refresh: () => Promise<void>;
  update: (patch: Partial<Omit<Profile, 'id'>>) => Promise<string | null>;
}>({ state: { status: 'loading' }, refresh: async () => {}, update: async () => null });

const COLUMNS =
  'id, native_lang, target_lang, level, auto_save, notification_settings, timezone, streak_days, freeze_available, last_study_date, onboarded_at';

export function ProfileProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [state, setState] = useState<ProfileState>({ status: 'loading' });

  const refresh = useCallback(
    () =>
      Promise.resolve(supabase.from('profiles').select(COLUMNS).eq('id', userId).maybeSingle()).then(
        ({ data, error }) => {
          if (error) setState({ status: 'error', message: error.message });
          else if (!data) setState({ status: 'error', message: 'profiles 행이 없어요 (가입 트리거 확인).' });
          else setState({ status: 'ready', profile: data as Profile });
        },
      ),
    [userId],
  );

  const update = useCallback(
    async (patch: Partial<Omit<Profile, 'id'>>) => {
      const { data, error } = await supabase.from('profiles').update(patch).eq('id', userId).select(COLUMNS).single();
      if (error) return error.message;
      setState({ status: 'ready', profile: data as Profile });
      return null;
    },
    [userId],
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  return <Ctx.Provider value={{ state, refresh, update }}>{children}</Ctx.Provider>;
}

export function useProfileState() {
  return useContext(Ctx);
}

/** ready 상태 아래에서만 */
export function useProfile() {
  const { state, refresh, update } = useContext(Ctx);
  if (state.status !== 'ready') throw new Error('useProfile은 프로필을 불러온 뒤에만 쓸 수 있어요.');
  return { profile: state.profile, refresh, update };
}

// 0-1 학습 언어 (Figma: 영·서·일·중). short = 홈 우상단 언어 칩
// flag: MVP는 언어마다 하나로 고정 (영어 🇺🇸 · 스페인어 🇪🇸, plan.md §12-B #12)
export const LANGUAGES: { code: string; label: string; native: string; short: string; flag: string }[] = [
  { code: 'en', label: '영어', native: 'English', short: 'EN', flag: '🇺🇸' },
  { code: 'es', label: '스페인어', native: 'Español', short: 'ES', flag: '🇪🇸' },
  { code: 'ja', label: '일본어', native: '日本語', short: 'JA', flag: '🇯🇵' },
  { code: 'zh', label: '중국어', native: '中文', short: 'ZH', flag: '🇨🇳' },
];

// 0-2 레벨 — 화면에는 4단계 + '잘 모르겠어요'(→ A1). DB는 CEFR 코드 그대로
export const LEVELS: { code: string; label: string; sub: string }[] = [
  { code: 'A1', label: '입문', sub: '인사·기본 단어' },
  { code: 'A2', label: '초급', sub: '간단한 일상 회화' },
  { code: 'B1', label: '중급', sub: '일상 대화, 기사 일부' },
  { code: 'B2', label: '고급', sub: '기사·영상 대부분 이해' },
];
export const LEVEL_UNKNOWN = { code: 'unknown', label: '잘 모르겠어요', sub: '초급(A1)에서 시작해 공부하면서 맞춰가요' };

export function levelLabel(code: string): string {
  if (code === 'C1' || code === 'C2') return '고급';
  return LEVELS.find((l) => l.code === code)?.label ?? code;
}

export function languageOf(code: string | null | undefined) {
  return LANGUAGES.find((l) => l.code === code);
}

/** 기기에 저장된 학습 언어 목록 + 지금 언어 (목록이 비어 있으면 지금 언어 하나) */
export function learningLangs(saved: string[], current: string | null): string[] {
  const list = saved.filter((c) => LANGUAGES.some((l) => l.code === c));
  if (current && !list.includes(current)) list.unshift(current);
  return list;
}
