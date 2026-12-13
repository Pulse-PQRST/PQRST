// profiles 행 + 학습 언어(user_languages) — 앱 전체에서 같이 쓴다
//   마이그레이션 v2·plan.md §12-C: 학습 언어 목록·순서·언어별 레벨·출제량·쉬운 단어 가리기를 기기 대신 DB에 (익명 계정에
//   정식 로그인을 연결해도 같은 user id라 이어짐). profiles.level은 v2부터 안 씀 — 레벨은 user_languages
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';

import { supabase } from './supabase';

/** profiles.notification_settings (schema.md §7 v2 모양, plan.md §12-D) */
export interface NotificationSettings {
  enabled: boolean;
  skipped: boolean;
  /** '최근 공부한 시간대 (자동)' 줄 */
  auto_time: boolean;
  /** 직접 추가한 시간들 "HH:MM" (최대 5개) */
  times: string[];
  nudge_time: string; // 재촉 알림 "21:00"
  /** '알림 받지 않을 시간' — 기본 없음(null), 켜면 [시작, 끝] */
  quiet: [string, string] | null;
  /** v1 키 — v2 백필이 times로 옮김. 새로 쓰지 않음 */
  study_time?: string | null;
}

export const MAX_CUSTOM_TIMES = 5;

export interface Profile {
  id: string;
  native_lang: string;
  target_lang: string | null;
  level: string;
  auto_save: boolean;
  quiz_size: number;
  hide_easy: boolean;
  notification_settings: NotificationSettings;
  timezone: string;
  streak_days: number;
  freeze_available: number;
  last_study_date: string | null;
  onboarded_at: string | null;
}

export interface UserLanguage {
  lang: string;
  level: string;
  level_auto: boolean;
  level_changed_at: string | null;
  position: number;
}

type ProfileState =
  | { status: 'loading' }
  | { status: 'ready'; profile: Profile; languages: UserLanguage[] }
  | { status: 'error'; message: string };

type LangInput = { lang: string; level?: string; level_auto?: boolean };

const Ctx = createContext<{
  state: ProfileState;
  refresh: () => Promise<void>;
  update: (patch: Partial<Omit<Profile, 'id'>>) => Promise<string | null>;
  /** 학습 언어 목록을 이 순서로 (빠진 언어는 지움, 새 언어는 레벨 A1). 지금 언어가 빠지면 첫 언어로 */
  saveLanguages: (list: LangInput[]) => Promise<string | null>;
  setLevel: (lang: string, level: string, auto: boolean) => Promise<string | null>;
}>({
  state: { status: 'loading' },
  refresh: async () => {},
  update: async () => null,
  saveLanguages: async () => null,
  setLevel: async () => null,
});

const COLUMNS =
  'id, native_lang, target_lang, level, auto_save, quiz_size, hide_easy, notification_settings, timezone, streak_days, freeze_available, last_study_date, onboarded_at';
const LANG_COLUMNS = 'lang, level, level_auto, level_changed_at, position';

/** v1 모양(study_time·quiet 고정)이 남아 있어도 v2 모양으로 읽는다 */
export function normalizeSettings(raw: Partial<NotificationSettings> | null | undefined): NotificationSettings {
  const r = raw ?? {};
  const times = Array.isArray(r.times) ? r.times : r.study_time ? [r.study_time] : [];
  return {
    enabled: r.enabled ?? true,
    skipped: r.skipped ?? false,
    auto_time: r.auto_time ?? !r.study_time,
    times: [...new Set(times)].sort().slice(0, MAX_CUSTOM_TIMES),
    nudge_time: r.nudge_time || '21:00',
    quiet: Array.isArray(r.quiet) && r.quiet.length === 2 ? [r.quiet[0], r.quiet[1]] : null,
  };
}

export function ProfileProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [state, setState] = useState<ProfileState>({ status: 'loading' });

  const refresh = useCallback(
    () =>
      Promise.all([
        supabase.from('profiles').select(COLUMNS).eq('id', userId).maybeSingle(),
        supabase.from('user_languages').select(LANG_COLUMNS).order('position').order('created_at'),
      ]).then(([p, l]) => {
        if (p.error) return setState({ status: 'error', message: p.error.message });
        if (!p.data) return setState({ status: 'error', message: 'profiles 행이 없어요 (가입 트리거 확인).' });
        const profile = p.data as Profile;
        setState({
          status: 'ready',
          profile: { ...profile, notification_settings: normalizeSettings(profile.notification_settings) },
          languages: (l.data ?? []) as UserLanguage[],
        });
      }),
    [userId],
  );

  const reloadLanguages = useCallback(async () => {
    const { data, error } = await supabase.from('user_languages').select(LANG_COLUMNS).order('position');
    if (error) return error.message;
    setState((s) => (s.status === 'ready' ? { ...s, languages: (data ?? []) as UserLanguage[] } : s));
    return null;
  }, []);

  const update = useCallback(
    async (patch: Partial<Omit<Profile, 'id'>>) => {
      const { data, error } = await supabase.from('profiles').update(patch).eq('id', userId).select(COLUMNS).single();
      if (error) return error.message;
      const profile = data as Profile;
      setState((s) => ({
        status: 'ready',
        profile: { ...profile, notification_settings: normalizeSettings(profile.notification_settings) },
        languages: s.status === 'ready' ? s.languages : [],
      }));
      return null;
    },
    [userId],
  );

  const saveLanguages = useCallback(
    async (list: LangInput[]) => {
      if (!list.length) return '학습 언어는 1개 이상이어야 해요.';
      const current = state.status === 'ready' ? state.languages : [];
      const rows = list.map((x, i) => {
        const old = current.find((c) => c.lang === x.lang);
        return {
          user_id: userId,
          lang: x.lang,
          position: i,
          level: x.level ?? old?.level ?? 'A1',
          level_auto: x.level_auto ?? old?.level_auto ?? false,
        };
      });
      const up = await supabase.from('user_languages').upsert(rows, { onConflict: 'user_id,lang' });
      if (up.error) return up.error.message;
      const removed = current.map((c) => c.lang).filter((c) => !list.some((x) => x.lang === c));
      if (removed.length) {
        const del = await supabase.from('user_languages').delete().in('lang', removed);
        if (del.error) return del.error.message;
      }
      const target = state.status === 'ready' ? state.profile.target_lang : null;
      if (!target || !list.some((x) => x.lang === target)) {
        const err = await update({ target_lang: list[0].lang });
        if (err) return err;
      }
      return reloadLanguages();
    },
    [state, userId, update, reloadLanguages],
  );

  const setLevel = useCallback(
    async (lang: string, level: string, auto: boolean) => {
      const { error } = await supabase
        .from('user_languages')
        .upsert(
          { user_id: userId, lang, level, level_auto: auto, level_changed_at: new Date().toISOString() },
          { onConflict: 'user_id,lang' },
        );
      if (error) return error.message;
      return reloadLanguages();
    },
    [userId, reloadLanguages],
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  return <Ctx.Provider value={{ state, refresh, update, saveLanguages, setLevel }}>{children}</Ctx.Provider>;
}

export function useProfileState() {
  return useContext(Ctx);
}

/** ready 상태 아래에서만 */
export function useProfile() {
  const { state, refresh, update, saveLanguages, setLevel } = useContext(Ctx);
  if (state.status !== 'ready') throw new Error('useProfile은 프로필을 불러온 뒤에만 쓸 수 있어요.');
  return { profile: state.profile, languages: state.languages, refresh, update, saveLanguages, setLevel };
}

// 0-1 학습 언어 (Figma: 영·서·일·중). short = 홈 우상단 언어 칩
// flag: MVP는 언어마다 하나로 고정 (영어 🇺🇸 · 스페인어 🇪🇸, plan.md §12-B #12)
export const LANGUAGES: { code: string; label: string; native: string; short: string; flag: string }[] = [
  { code: 'en', label: '영어', native: 'English', short: 'EN', flag: '🇺🇸' },
  { code: 'es', label: '스페인어', native: 'Español', short: 'ES', flag: '🇪🇸' },
  { code: 'ja', label: '일본어', native: '日本語', short: 'JA', flag: '🇯🇵' },
  { code: 'zh', label: '중국어', native: '中文', short: 'ZH', flag: '🇨🇳' },
];

// 0-2 레벨 — 화면에는 4단계 + '잘 모르겠어요'(→ A1에서 시작 + 적응형, §12-I ②). DB는 CEFR 코드 그대로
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

/** 학습 언어 코드 목록 (설정에서 정한 순서) + 지금 언어 (목록이 비어 있으면 지금 언어 하나) */
export function learningLangs(languages: { lang: string }[] | string[], current: string | null): string[] {
  const codes = (languages as (string | { lang: string })[]).map((x) => (typeof x === 'string' ? x : x.lang));
  const list = codes.filter((c) => LANGUAGES.some((l) => l.code === c));
  if (current && !list.includes(current)) list.unshift(current);
  return list;
}
