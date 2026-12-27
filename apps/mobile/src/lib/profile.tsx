// profiles 행 + 학습 언어(user_languages) — 앱 전체에서 같이 쓴다
//   학습 언어 목록·순서·언어별 레벨·출제량·쉬운 단어 가리기는 기기 대신 DB에 (익명 계정에 정식 로그인을 연결해도
//   같은 user id라 이어짐). profiles.level은 안 씀 — 레벨은 user_languages
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';

import { t } from '@/i18n';

import { isNetworkError } from './connection';
import { errorMessage } from './errors';
import { DAILY_MAX, DAILY_MIN, DEFAULT_QUIET } from './notify-plan';
import { keepReady } from './profile-state';
import { forgetRefreshFailure, supabase } from './supabase';
import { useReconnected } from './use-connection';

/** profiles.notification_settings. 보내는 시각은 앱이 계산한다 (notify-plan.ts) */
export interface NotificationSettings {
  enabled: boolean;
  skipped: boolean;
  /** 하루 최대 일반 알림 수 2~5 (기본 2) */
  daily_count: number;
  /** 방해 금지 [시작, 끝] (기본 23:00~08:00) */
  quiet: [string, string];
  /** Streak 지키기 알림 (기본 켬) */
  streak_nudge: boolean;
}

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
  /** 검토할 표현이 남았는데 '학습 시작'을 누르면 먼저 안내 */
  review_reminder: boolean;
  /** 외부 AI로 보내는 것에 동의한 시각. null이면 동의 화면(app/ai-consent)을 먼저 보인다 */
  ai_consent_at: string | null;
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
  'id, native_lang, target_lang, level, auto_save, quiz_size, hide_easy, notification_settings, timezone, streak_days, freeze_available, last_study_date, onboarded_at, review_reminder, ai_consent_at';
const RETRY_MS = 5000;
const LANG_COLUMNS = 'lang, level, level_auto, level_changed_at, position';

/** DB에 예전 모양(auto_time·times·nudge_time, quiet null)이 남아 있어도 지금 모양으로 읽는다 */
export function normalizeSettings(raw: Partial<Record<string, unknown>> | null | undefined): NotificationSettings {
  const r = (raw ?? {}) as Record<string, unknown>;
  const n = Number(r.daily_count);
  const q = r.quiet;
  return {
    enabled: r.enabled !== false,
    skipped: r.skipped === true,
    daily_count: Number.isFinite(n) ? Math.min(DAILY_MAX, Math.max(DAILY_MIN, Math.round(n))) : DAILY_MIN,
    quiet: Array.isArray(q) && q.length === 2 && q.every((x) => typeof x === 'string') ? [q[0], q[1]] : DEFAULT_QUIET,
    streak_nudge: r.streak_nudge !== false,
  };
}

export function ProfileProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [state, setState] = useState<ProfileState>({ status: 'loading' });

  const refresh = useCallback(
    () =>
      Promise.all([
        supabase.from('profiles').select(COLUMNS).eq('id', userId).maybeSingle(),
        supabase.from('user_languages').select(LANG_COLUMNS).order('position').order('created_at'),
      ]).then(async ([p, l]) => {
        const failed = p.error ?? l.error;
        if (failed) return setState((s) => keepReady(s, { status: 'error', message: errorMessage(failed, t.errors.offline) }));
        if (!p.data) {
          // 다른 기기에서 계정을 지웠다 → 이 기기도 로그아웃해 첫 화면으로
          const { data, error } = await supabase.auth.getUser();
          if (isNetworkError(error)) return setState((s) => keepReady(s, { status: 'error', message: t.errors.offline }));
          if (!data.user) return void (await supabase.auth.signOut({ scope: 'local' }));
        }
        if (!p.data) return setState({ status: 'error', message: 'profiles 행이 없어요 (가입 트리거 확인).' }); // i18n-ignore 개발자용
        const profile = p.data as Profile;
        setState({
          status: 'ready',
          profile: { ...profile, notification_settings: normalizeSettings(profile.notification_settings as unknown as Record<string, unknown>) },
          languages: (l.data ?? []) as UserLanguage[],
        });
      }),
    [userId],
  );

  const reloadLanguages = useCallback(async () => {
    const { data, error } = await supabase.from('user_languages').select(LANG_COLUMNS).order('position');
    if (error) return errorMessage(error);
    setState((s) => (s.status === 'ready' ? { ...s, languages: (data ?? []) as UserLanguage[] } : s));
    return null;
  }, []);

  const update = useCallback(
    async (patch: Partial<Omit<Profile, 'id'>>) => {
      const { data, error } = await supabase.from('profiles').update(patch).eq('id', userId).select(COLUMNS).single();
      if (error) return errorMessage(error);
      const profile = data as Profile;
      setState((s) => ({
        status: 'ready',
        profile: { ...profile, notification_settings: normalizeSettings(profile.notification_settings as unknown as Record<string, unknown>) },
        languages: s.status === 'ready' ? s.languages : [],
      }));
      return null;
    },
    [userId],
  );

  const saveLanguages = useCallback(
    async (list: LangInput[]) => {
      if (!list.length) return t.errors.needOneLanguage;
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
      if (up.error) return errorMessage(up.error);
      const removed = current.map((c) => c.lang).filter((c) => !list.some((x) => x.lang === c));
      if (removed.length) {
        const del = await supabase.from('user_languages').delete().in('lang', removed);
        if (del.error) return errorMessage(del.error);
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
      if (error) return errorMessage(error);
      return reloadLanguages();
    },
    [userId, reloadLanguages],
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  // 처음부터 불러오지 못했으면(오프라인으로 켬) 연결될 때 저절로 들어가게
  const failed = state.status === 'error';
  useEffect(() => {
    if (!failed) return;
    const timer = setInterval(() => {
      forgetRefreshFailure();
      refresh();
    }, RETRY_MS);
    return () => clearInterval(timer);
  }, [failed, refresh]);
  useReconnected(refresh);

  return <Ctx.Provider value={{ state, refresh, update, saveLanguages, setLevel }}>{children}</Ctx.Provider>;
}

export function useProfileState() {
  return useContext(Ctx);
}

/** ready 상태 아래에서만 */
export function useProfile() {
  const { state, refresh, update, saveLanguages, setLevel } = useContext(Ctx);
  if (state.status !== 'ready') throw new Error('useProfile은 프로필을 불러온 뒤에만 쓸 수 있어요.'); // i18n-ignore 개발자용
  return { profile: state.profile, languages: state.languages, refresh, update, saveLanguages, setLevel };
}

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
export function learningLangs(languages: { lang: string }[] | string[], current: string | null): string[] {
  const codes = (languages as (string | { lang: string })[]).map((x) => (typeof x === 'string' ? x : x.lang));
  const list = codes.filter((c) => LANGUAGES.some((l) => l.code === c));
  if (current && !list.includes(current)) list.unshift(current);
  return list;
}
