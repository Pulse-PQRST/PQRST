// 회원가입 때의 동의 저장, 온보딩 결과 저장(마지막 단계에서 한 번에 DB로)
//   user_languages(언어·순서·레벨) → 기본 덱 → profiles(지금 언어·자동 저장·알림·onboarded_at) 순서
//   (profiles.target_lang 트리거가 기본 user_languages 행을 만들기 전에 언어별 레벨을 먼저 넣는다)
import { t } from '@/i18n';

import { type ConsentKey, consentPatch, CONSENTS } from './consent';
import { saveDeckFailure } from './deck-notice';
import { addDeck, type Topic } from './decks';
import { errorMessage } from './errors';
import { logEvent } from './events';
import { logInstall } from './install-log';
import { DEFAULT_QUIET } from './notify-plan';
import type { NotificationSettings } from './profile';
import { supabase } from './supabase';

export interface OnboardingResult {
  /** 목록 순서 — 첫 언어가 지금 언어 */
  langs: string[];
  /** 언어 → CEFR 코드 또는 'unknown'(잘 모르겠어요 → A1 + 자동) */
  levels: Record<string, string>;
  /** 기본 덱을 추가할 언어 */
  deckLangs: string[];
  /** 언어 → 고른 주제. 없거나 비면 주제 없는 기본 덱 */
  topics: Record<string, Topic[]>;
  autoSave: boolean;
  /** 하루 문제 개수 */
  quizSize: number;
  notify: boolean;
  dailyCount: number;
}

/** 회원가입하면서 한 동의. 계정이 생긴 직후에 부른다. 실패하면 오류 문구 */
export async function saveConsents(userId: string, checked: readonly ConsentKey[]): Promise<string | null> {
  const { error } = await supabase.from('profiles').update(consentPatch(CONSENTS, checked, new Date().toISOString())).eq('id', userId);
  return error ? errorMessage(error, t.settings.email.signUpFailed) : null;
}

export async function applyOnboarding(userId: string, r: OnboardingResult): Promise<string | null> {
  const rows = r.langs.map((lang, i) => {
    const lv = r.levels[lang] ?? 'unknown';
    return {
      user_id: userId,
      lang,
      position: i,
      level: lv === 'unknown' ? 'A1' : lv,
      level_auto: lv === 'unknown',
    };
  });
  const up = await supabase.from('user_languages').upsert(rows, { onConflict: 'user_id,lang' });
  if (up.error) return errorMessage(up.error, t.errors.saveFailedRetry);
  // 이번에 고르지 않은 언어는 지움 — 저장 실패 뒤 언어를 바꿔 다시 누르거나, 이미 행이 있던 계정
  const del = await supabase
    .from('user_languages')
    .delete()
    .eq('user_id', userId)
    .not('lang', 'in', `(${r.langs.join(',')})`);
  if (del.error) return errorMessage(del.error, t.errors.saveFailedRetry);
  // 기본 덱. 실패해도 시작은 막지 않고 홈에서 한 번 알린다 (저장 목록에서 다시 추가할 수 있음). 같은 선택으로 다시 불러도 겹치지 않는다
  //   아래 profiles 저장보다 먼저 한다. 반대로 하면 그 사이 앱이 꺼졌을 때 덱도 알림도 없이 끝난다
  const failed: string[] = [];
  await Promise.all(
    r.deckLangs.map((lang) =>
      addDeck(lang, rows.find((x) => x.lang === lang)?.level ?? 'A1', r.topics[lang]).catch((e) => {
        console.warn('add deck', lang, String(e));
        failed.push(lang);
      }),
    ),
  );
  await saveDeckFailure(failed).catch(() => {});
  const settings: NotificationSettings = {
    enabled: r.notify,
    skipped: !r.notify,
    daily_count: r.dailyCount,
    quiet: DEFAULT_QUIET,
    streak_nudge: true,
  };
  const { error } = await supabase
    .from('profiles')
    .update({
      target_lang: r.langs[0],
      auto_save: r.autoSave,
      quiz_size: r.quizSize,
      notification_settings: settings,
      onboarded_at: new Date().toISOString(),
    })
    .eq('id', userId);
  if (error) return errorMessage(error, t.errors.saveFailedRetry);
  logEvent('onboarding_completed', {
    langs: r.langs,
    levels: r.levels,
    decks: r.deckLangs,
    topics: Object.fromEntries(r.deckLangs.map((lang) => [lang, r.topics[lang] ?? []])),
    auto_save: r.autoSave,
    quiz_size: r.quizSize,
    notifications: r.notify,
    daily_count: r.dailyCount,
  });
  logInstall({ name: 'onboarding_done', account: (await supabase.auth.getSession()).data.session?.user.email ? 'email' : 'anonymous' });
  return null;
}
