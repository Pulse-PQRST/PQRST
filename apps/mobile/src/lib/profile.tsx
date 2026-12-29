// profiles 행 + 학습 언어(user_languages) — 앱 전체에서 같이 쓴다
//   학습 언어 목록·순서·언어별 레벨·출제량·쉬운 단어 가리기는 기기 대신 DB에 (익명 계정에 정식 로그인을 연결해도
//   같은 user id라 이어짐). profiles.level은 안 씀 — 레벨은 user_languages
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { t } from '@/i18n';

import { isNetworkError } from './connection';
import { errorMessage } from './errors';
import { createQueue } from './in-order';
import { learningLangs } from './languages';
import { DAILY_DEFAULT, DAILY_MAX, DAILY_MIN, DEFAULT_QUIET } from './notify-plan';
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
  auto_save: boolean;
  quiz_size: number;
  hide_easy: boolean;
  notification_settings: NotificationSettings;
  timezone: string;
  streak_days: number;
  last_study_date: string | null;
  onboarded_at: string | null;
  /** 검토할 표현이 남았는데 '학습 시작'을 누르면 먼저 안내 */
  review_reminder: boolean;
  /** 개인정보 수집·이용에 동의하고 만 14세 이상이라고 확인한 시각. 둘 중 하나라도 null이면 동의 화면(app/consent)을 먼저 보인다 */
  privacy_consent_at: string | null;
  /** 외부 AI로 보내는 것에 동의한 시각 */
  ai_consent_at: string | null;
  /** 품질 개선을 위해 팀이 글과 사진을 보는 것에 동의한 시각 (선택). 설정에서 끄면 null */
  quality_consent_at: string | null;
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

type Patch = Partial<Omit<Profile, 'id'>>;

const Ctx = createContext<{
  state: ProfileState;
  /** 다시 불러온다. 불러오지 못했으면 그 이유 (전에 불러온 값은 그대로 둔다) */
  refresh: () => Promise<string | null>;
  /** 저장은 부른 순서대로 하나씩. 지금 값에 따라 바꾸려면 함수로 준다 (앞의 저장이 끝난 뒤의 값을 받는다) */
  update: (patch: Patch | ((now: Profile) => Patch)) => Promise<string | null>;
  /** 학습 언어 목록을 change가 돌려준 순서로 (빠진 언어는 지움, 새 언어는 레벨 A1). 지금 언어가 빠지면 첫 언어로 */
  saveLanguages: (change: (now: string[]) => string[]) => Promise<string | null>;
  setLevel: (lang: string, level: string, auto: boolean) => Promise<string | null>;
}>({
  state: { status: 'loading' },
  refresh: async () => null,
  update: async () => null,
  saveLanguages: async () => null,
  setLevel: async () => null,
});

const COLUMNS =
  'id, native_lang, target_lang, auto_save, quiz_size, hide_easy, notification_settings, timezone, streak_days, last_study_date, onboarded_at, review_reminder, privacy_consent_at, ai_consent_at, quality_consent_at';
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
    daily_count: Number.isFinite(n) ? Math.min(DAILY_MAX, Math.max(DAILY_MIN, Math.round(n))) : DAILY_DEFAULT,
    quiet: Array.isArray(q) && q.length === 2 && q.every((x) => typeof x === 'string') ? [q[0], q[1]] : DEFAULT_QUIET,
    streak_nudge: r.streak_nudge !== false,
  };
}

export function ProfileProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [state, show] = useState<ProfileState>({ status: 'loading' });
  // 화면이 다시 그려지기 전에도 다음 저장이 최신 값을 보도록 따로 들고 있는다
  const latest = useRef(state);
  const setState = useCallback((next: ProfileState | ((s: ProfileState) => ProfileState)) => {
    latest.current = typeof next === 'function' ? next(latest.current) : next;
    show(latest.current);
  }, []);
  // 저장이 끝나기 전에 다른 것을 또 바꾸면 옛 값으로 덮어쓰지 않게 하나씩 저장한다
  const [queue] = useState(createQueue);
  /** 끝난 저장 수 */
  const saves = useRef(0);
  const inOrder = useCallback(
    <R,>(job: () => Promise<R>) =>
      queue(job).finally(() => {
        saves.current += 1;
      }),
    [queue],
  );

  const refresh = useCallback(async (): Promise<string | null> => {
    const fail = (e: unknown) => {
      const message = errorMessage(e);
      // 처음부터 불러오지 못한 화면은 연결되면 저절로 들어간다 (아래 RETRY_MS). 세션을 확인하지 못했을 때와 같은 문구로
      setState((s) => keepReady(s, { status: 'error', message: isNetworkError(e) ? t.errors.offline : message }));
      return message;
    };
    let before: number;
    let p, l;
    do {
      before = saves.current;
      [p, l] = await Promise.all([
        supabase.from('profiles').select(COLUMNS).eq('id', userId).maybeSingle(),
        supabase.from('user_languages').select(LANG_COLUMNS).order('position').order('created_at'),
      ]);
    } while (saves.current !== before); // 받는 사이 저장했으면 옛 값일 수 있다
    const failed = p.error ?? l.error;
    if (failed) return fail(failed);
    if (!p.data) {
      // 다른 기기에서 계정을 지웠다 → 이 기기도 로그아웃해 첫 화면으로
      const { data, error } = await supabase.auth.getUser();
      // 서버가 없는 계정이라고 답했을 때만. 연결이나 서버 문제로 확인하지 못한 것이면 로그아웃하지 않는다
      const status = error?.status ?? 0;
      if (error && (status < 400 || status >= 500 || status === 429)) {
        return fail(error);
      }
      if (!data.user) {
        await supabase.auth.signOut({ scope: 'local' });
        return null;
      }
      const message = 'profiles 행이 없어요 (가입 트리거 확인).'; // i18n-ignore 개발자용
      setState({ status: 'error', message });
      return message;
    }
    const profile = p.data as Profile;
    setState({
      status: 'ready',
      profile: { ...profile, notification_settings: normalizeSettings(profile.notification_settings as unknown as Record<string, unknown>) },
      languages: (l.data ?? []) as UserLanguage[],
    });
    return null;
  }, [userId, setState]);

  /** 저장하지 못한 이유. 내 행이 없으면 다른 기기에서 계정을 지운 것일 수 있어 다시 불러온다 (지웠으면 refresh가 로그아웃한다) */
  const saveFailed = useCallback(
    (error: { code?: string }) => {
      if (error.code !== 'PGRST116' && error.code !== '23503') return errorMessage(error, t.errors.saveFailedRetry);
      refresh();
      return t.errors.accountGone;
    },
    [refresh],
  );

  /** 저장한 학습 언어를 먼저 화면에 넣고 다시 받는다. 다시 받지 못한 것은 오류로 알리지 않는다 (저장은 됐는데 안 된 것처럼 보인다) */
  const showLanguages = useCallback(
    async (change: (now: UserLanguage[]) => UserLanguage[]) => {
      const put = (next: (now: UserLanguage[]) => UserLanguage[]) =>
        setState((s) => (s.status === 'ready' ? { ...s, languages: next(s.languages) } : s));
      put(change);
      const { data } = await supabase.from('user_languages').select(LANG_COLUMNS).order('position').order('created_at');
      if (data) put(() => data as UserLanguage[]);
    },
    [setState],
  );

  const write = useCallback(
    async (patch: Patch) => {
      const { data, error } = await supabase.from('profiles').update(patch).eq('id', userId).select(COLUMNS).single();
      if (error) return saveFailed(error);
      const profile = data as Profile;
      setState((s) => ({
        status: 'ready',
        profile: { ...profile, notification_settings: normalizeSettings(profile.notification_settings as unknown as Record<string, unknown>) },
        languages: s.status === 'ready' ? s.languages : [],
      }));
      return null;
    },
    [userId, setState, saveFailed],
  );

  const update = useCallback(
    (patch: Patch | ((now: Profile) => Patch)) =>
      inOrder(async () => {
        if (typeof patch !== 'function') return write(patch);
        const now = latest.current;
        return now.status === 'ready' ? write(patch(now.profile)) : t.errors.offline;
      }),
    [inOrder, write],
  );

  const saveLanguages = useCallback(
    (change: (now: string[]) => string[]) =>
      inOrder(async () => {
        if (latest.current.status !== 'ready') return t.errors.offline;
        // 이 기기가 들고 있는 목록은 옛것일 수 있다. 그대로 쓰면 다른 기기에서 뺀 언어가 돌아오고, 바꾼 난이도가 되돌아간다
        const [p, l] = await Promise.all([
          supabase.from('profiles').select('target_lang').eq('id', userId).single(),
          supabase.from('user_languages').select(LANG_COLUMNS).order('position').order('created_at'),
        ]);
        const failed = p.error ?? l.error;
        if (failed) return saveFailed(failed);
        const current = l.data as UserLanguage[];
        const target = p.data?.target_lang as string | null;
        const list = change(learningLangs(current, target));
        if (!list.length) return t.errors.needOneLanguage;
        const rows = list.map((lang, i) => {
          const old = current.find((c) => c.lang === lang);
          return {
            user_id: userId,
            lang,
            position: i,
            level: old?.level ?? 'A1',
            // 새로 넣은 언어는 A1에서 자동으로 맞추기 (온보딩 '잘 모르겠어요', 글을 저장해 들어온 언어와 같음)
            level_auto: old?.level_auto ?? true,
          };
        });
        const up = await supabase.from('user_languages').upsert(rows, { onConflict: 'user_id,lang' });
        if (up.error) return saveFailed(up.error);
        const removed = current.map((c) => c.lang).filter((c) => !list.includes(c));
        if (removed.length) {
          const del = await supabase.from('user_languages').delete().in('lang', removed);
          if (del.error) return errorMessage(del.error, t.errors.saveFailedRetry);
        }
        if (!target || !list.includes(target)) {
          const err = await write({ target_lang: list[0] });
          if (err) return err;
        }
        await showLanguages(() =>
          rows.map(({ user_id: _, ...row }) => ({ ...row, level_changed_at: current.find((c) => c.lang === row.lang)?.level_changed_at ?? null })),
        );
        return null;
      }),
    [inOrder, userId, write, showLanguages, saveFailed],
  );

  const setLevel = useCallback(
    (lang: string, level: string, auto: boolean) =>
      inOrder(async () => {
        const row = { level, level_auto: auto, level_changed_at: new Date().toISOString() };
        const { data, error } = await supabase.from('user_languages').update(row).eq('user_id', userId).eq('lang', lang).select(LANG_COLUMNS);
        if (error) return saveFailed(error);
        let saved = data as UserLanguage[];
        if (!saved.length) {
          // 다른 기기에서 뺀 언어면 되살리지 않는다. 지금 언어는 행이 없어도 화면에 보이므로 새로 넣는다
          const now = latest.current;
          if (now.status === 'ready' && now.profile.target_lang !== lang) {
            await refresh();
            return t.errors.notFound;
          }
          const add = await supabase
            .from('user_languages')
            .upsert({ user_id: userId, lang, ...row }, { onConflict: 'user_id,lang' })
            .select(LANG_COLUMNS);
          if (add.error) return saveFailed(add.error);
          saved = add.data as UserLanguage[];
        }
        await showLanguages((now) => (now.some((x) => x.lang === lang) ? now.map((x) => saved.find((y) => y.lang === x.lang) ?? x) : [...now, ...saved]));
        return null;
      }),
    [inOrder, userId, showLanguages, refresh, saveFailed],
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

/** 학습 언어의 난이도 행 (learningLangs 순서). 행이 아직 없는 언어는 A1로 본다 */
export function learningRows(languages: UserLanguage[], current: string | null): UserLanguage[] {
  return learningLangs(languages, current).map(
    (lang) => languages.find((l) => l.lang === lang) ?? { lang, level: 'A1', level_auto: false, level_changed_at: null, position: 0 },
  );
}
