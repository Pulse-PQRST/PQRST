// 기기에만 저장하는 설정 (DB 칸이 없는 것) — docs/questions.md 2026-12-13 [F0·F9]
//   learningLangs: 온보딩 0-1에서 고른 학습 언어들 (지금 공부하는 1개는 profiles.target_lang)
//   quizSize: 출제량 적게 10 / 보통 20 / 많이 30 (9-5)
//   hideEasy: 5-2 '쉬운 단어 가리기'
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';

export interface Prefs {
  learningLangs: string[];
  quizSize: 10 | 20 | 30;
  hideEasy: boolean;
}

const DEFAULTS: Prefs = { learningLangs: [], quizSize: 20, hideEasy: true };
const KEY = 'prefs.v1';

const Ctx = createContext<{ prefs: Prefs; ready: boolean; setPrefs: (patch: Partial<Prefs>) => void }>({
  prefs: DEFAULTS,
  ready: false,
  setPrefs: () => {},
});

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setState] = useState<Prefs>(DEFAULTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => raw && setState({ ...DEFAULTS, ...(JSON.parse(raw) as Partial<Prefs>) }))
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const setPrefs = useCallback((patch: Partial<Prefs>) => {
    setState((prev) => {
      const next = { ...prev, ...patch };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  return <Ctx.Provider value={{ prefs, ready, setPrefs }}>{children}</Ctx.Provider>;
}

export function usePrefs() {
  return useContext(Ctx);
}

export const QUIZ_SIZES: { value: Prefs['quizSize']; label: string }[] = [
  { value: 10, label: '적게' },
  { value: 20, label: '보통' },
  { value: 30, label: '많이' },
];

/** 루틴 알림 시간 (0-4 '알림 시간 추가' · 9-5) */
export const ROUTINE_TIMES = ['07:30', '08:00', '12:30', '18:00', '19:00', '20:00', '21:30', '22:00'];
