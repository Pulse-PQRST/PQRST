// 진동 — 세기와 켜고 끄기(설정 → 앱 → 진동)를 한곳에서 맞춘다. 켜짐 상태는 기기에 저장한다 (기본 켬)
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

const KEY = 'haptics.on';
let on = true;
/** 앱을 켜자마자 울릴 일이 있어도 꺼 둔 것을 읽은 뒤에 정한다 */
const ready = AsyncStorage.getItem(KEY)
  .then((v) => {
    on = v !== '0';
  })
  .catch(() => {});

function play(ios: () => Promise<void>, android: () => Promise<void>) {
  if (Platform.OS === 'web') return;
  ready.then(() => (on ? (Platform.OS === 'android' ? android() : ios()) : undefined)).catch(() => {});
}
const android = (type: Haptics.AndroidHaptics) => () => Haptics.performAndroidHapticsAsync(type);

/** 버튼을 누르는 순간 (카드 뒤집기, 다시·어려움·쉬움) */
export const tapHaptic = () => play(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), android(Haptics.AndroidHaptics.Virtual_Key));
/** 정답, 오늘 목표 달성 */
export const successHaptic = () =>
  play(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), android(Haptics.AndroidHaptics.Confirm));
/** 오답. 틀린 것을 요란하게 알리지 않게 에러 진동 대신 약하게 한 번 */
export const softHaptic = () =>
  play(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft), android(Haptics.AndroidHaptics.Context_Click));
/** 슬라이더가 한 칸 움직일 때 */
export const stepHaptic = () => play(Haptics.selectionAsync, Haptics.selectionAsync);

/** 설정 화면의 스위치 */
export function useHapticsSetting() {
  const [value, setValue] = useState(on);
  useEffect(() => {
    ready.then(() => setValue(on));
  }, []);
  const change = (v: boolean) => {
    // 읽는 사이에 눌렀으면 누른 값이 우선
    ready.then(() => {
      on = v;
      setValue(v);
      if (v) tapHaptic(); // 켜면 어떤 느낌인지 바로 알게
      AsyncStorage.setItem(KEY, v ? '1' : '0').catch(() => {});
    });
  };
  return { value, change };
}
