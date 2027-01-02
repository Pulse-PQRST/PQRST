// 홈 streak 카드의 보상 — 학습하고 홈에 처음 돌아왔을 때 하루 한 번
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';

import { localDate } from './dates';
import { dueReward } from './streak-reward';

const KEY = 'streak_reward.shown';
/** 퀴즈 화면이 다 닫히고(약 0.3초) 카드가 보인 뒤 0.4초쯤 */
const WAIT_MS = 700;

/** 오늘 결과 화면에서 이미 축하했는지. 홈에서는 가볍게만 울린다 */
let celebrated = false;
export const markCelebrated = () => {
  celebrated = true;
};
export function takeCelebrated(): boolean {
  const was = celebrated;
  celebrated = false;
  return was;
}

/**
 * due: 보여 줄 보상의 이름 (없으면 null). 보여 준 뒤에도 앱을 켜 둔 동안은 그대로라 카드가 다시 그려지지 않는다
 * play: 지금 움직일지. loading: 전에 보여 줬는지 아직 모름
 */
export function useStreakReward(userId: string, lastStudyDate: string | null) {
  const [shown, setShown] = useState<string | null | undefined>(undefined);
  const [playing, setPlaying] = useState<string | null>(null);
  // 홈은 퀴즈 뒤에도 떠 있고, 목표를 채운 것은 그때 먼저 안다 → 홈이 맨 앞일 때만 움직인다
  const onHome = usePathname() === '/';
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then(setShown)
      .catch(() => setShown(null));
  }, []);

  const loading = shown === undefined;
  const due = loading ? null : dueReward(userId, lastStudyDate, localDate(), shown);
  const play = !!due && playing === due;
  useEffect(() => {
    if (!due || play || !onHome) return;
    const timer = setTimeout(() => {
      setPlaying(due);
      AsyncStorage.setItem(KEY, due).catch(() => {});
    }, WAIT_MS);
    return () => clearTimeout(timer);
  }, [due, play, onHome]);
  return { loading, due, play };
}
export type StreakReward = ReturnType<typeof useStreakReward>;
