// 학습 설정 — 기기 대신 계정(DB)에 저장
//   learningLangs: user_languages (설정에서 정한 순서) · quizSize: profiles.quiz_size(5~30, 5 단위) · hideEasy: profiles.hide_easy
//   기기에만 있던 옛 값(AsyncStorage 'prefs.v1')은 온보딩 뒤 첫 실행 때 한 번 DB로 올린다 (useLegacyPrefsUpload)
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect } from 'react';

import { logSettingChanged } from './events';
import { LANGUAGES, useProfile } from './profile';

export interface Prefs {
  learningLangs: string[];
  quizSize: number;
  hideEasy: boolean;
}

export const QUIZ_MIN = 5;
export const QUIZ_MAX = 30;
export const QUIZ_STEP = 5;

/** 프로필을 불러온 뒤에만 (useProfile과 같음) */
export function usePrefs() {
  const { profile, languages, update, saveLanguages } = useProfile();
  const prefs: Prefs = {
    learningLangs: languages.map((l) => l.lang),
    quizSize: profile.quiz_size,
    hideEasy: profile.hide_easy,
  };
  const setPrefs = useCallback(
    async (patch: Partial<Prefs>) => {
      const p: Parameters<typeof update>[0] = {};
      if (patch.quizSize !== undefined && patch.quizSize !== profile.quiz_size) {
        p.quiz_size = patch.quizSize;
      }
      if (patch.hideEasy !== undefined && patch.hideEasy !== profile.hide_easy) {
        p.hide_easy = patch.hideEasy;
      }
      if (Object.keys(p).length) {
        const err = await update(p);
        if (err) return err;
        // 저장된 것만 남긴다
        if (p.quiz_size !== undefined) logSettingChanged('quiz_size', profile.quiz_size, p.quiz_size);
        if (p.hide_easy !== undefined) logSettingChanged('hide_easy', profile.hide_easy, p.hide_easy);
      }
      if (patch.learningLangs) return saveLanguages(patch.learningLangs.map((lang) => ({ lang })));
      return null;
    },
    [profile.quiz_size, profile.hide_easy, update, saveLanguages],
  );
  return { prefs, setPrefs };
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
      if (extra.length) await saveLanguages([...have, ...extra].map((lang) => ({ lang })));
      await AsyncStorage.removeItem(LEGACY_KEY).catch(() => {});
    })().catch((e) => console.warn('legacy prefs', e));
    return () => {
      done = true;
    };
    // 첫 실행 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
