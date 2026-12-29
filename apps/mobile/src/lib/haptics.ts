// 진동 — 세기를 한곳에서 맞춘다. 끄고 싶은 사람은 기기 설정의 진동(터치 피드백)을 끄면 된다
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

function play(ios: () => Promise<void>, android: Haptics.AndroidHaptics) {
  if (Platform.OS === 'web') return;
  (Platform.OS === 'android' ? Haptics.performAndroidHapticsAsync(android) : ios()).catch(() => {});
}

/** 버튼을 누르는 순간 (카드 뒤집기, 다시·어려움·쉬움) */
export const tapHaptic = () => play(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), Haptics.AndroidHaptics.Virtual_Key);
/** 정답, 오늘 목표 달성 */
export const successHaptic = () =>
  play(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), Haptics.AndroidHaptics.Confirm);
/** 오답. 틀린 것을 요란하게 알리지 않게 에러 진동 대신 약하게 한 번 */
export const softHaptic = () => play(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft), Haptics.AndroidHaptics.Context_Click);
