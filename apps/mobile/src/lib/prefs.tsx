// 학습 설정 — 계정(DB)의 profiles에 저장하고, 바뀐 것을 이벤트로 남긴다
//   기기에만 있던 옛 값(AsyncStorage 'prefs.v1')은 온보딩 뒤 첫 실행 때 한 번 DB로 올린다 (useLegacyPrefsUpload)
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect } from 'react';

import { logSettingChanged } from './events';
import { type Profile, useProfile } from './profile';
import { LANGUAGES } from './languages';

export const QUIZ_MIN = 5;
export const QUIZ_MAX = 30;
export const QUIZ_STEP = 5;
/** 온보딩에서 처음 보이는 하루 문제 개수. DB 기본값과 같게 */
export const QUIZ_DEFAULT = 15;

type Setting = 'auto_save' | 'review_reminder' | 'quiz_size' | 'hide_easy';

/** 설정 하나 저장. 저장된 것만 setting_changed로 남긴다. 실패하면 이유를 돌려준다. 프로필을 불러온 뒤에만 (useProfile과 같음) */
export function useSaveSetting() {
  const { update } = useProfile();
  return useCallback(
    async <K extends Setting>(key: K, value: Profile[K]): Promise<string | null> => {
      let before = value;
      const err = await update((now) => {
        before = now[key];
        return { [key]: value };
      });
      if (!err && before !== value) logSettingChanged(key, before, value);
      return err;
    },
    [update],
  );
}

export const LEGACY_KEY = 'prefs.v1';

/** 옛 기기 설정 → DB 한 번. DB 값이 기본값일 때만 덮어씀 (다른 기기에서 바꾼 값을 지우지 않게) */
export function useLegacyPrefsUpload() {
  const { profile, languages, update, saveLanguages } = useProfile();
  useEffect(() => {
    let done = false;
    (async () => {
      const raw = await AsyncStorage.getItem(LEGACY_KEY).catch(() => null);
      if (!raw || done) return;
      const old = JSON.parse(raw) as Partial<{ learningLangs: string[]; quizSize: number; hideEasy: boolean }>;
      const patch: Parameters<typeof update>[0] = {};
      if (old.quizSize && profile.quiz_size === 20 && old.quizSize !== 20) patch.quiz_size = old.quizSize;
      if (old.hideEasy === false && profile.hide_easy) patch.hide_easy = false;
      if (Object.keys(patch).length) await update(patch);
      const have = languages.map((l) => l.lang);
      const extra = (old.learningLangs ?? []).filter((c) => !have.includes(c) && LANGUAGES.some((l) => l.code === c));
      if (extra.length) await saveLanguages((now) => [...now, ...extra.filter((c) => !now.includes(c))]);
      await AsyncStorage.removeItem(LEGACY_KEY).catch(() => {});
    })().catch((e) => console.warn('legacy prefs', e));
    return () => {
      done = true;
    };
    // 첫 실행 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
