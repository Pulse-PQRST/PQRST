// 신고할 때 같이 보내는 정보 — 어느 화면의 무엇인지. 번호만 보내고 저장한 글은 넣지 않는다
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { useEffect } from 'react';
import { Platform } from 'react-native';

/** 신고 손잡이와 온보딩의 안내를 보일지. 테스트 기간에는 TestFlight·APK에도 보인다. 스토어에 내기 전에 false로 바꾼다 */
export const REPORT_ON: boolean = true;

let current: string | null = null;

/** 지금 보고 있는 것의 번호. 화면을 떠나면 지운다 */
export function useReportContext(label: string) {
  useEffect(() => {
    current = label;
    return () => {
      if (current === label) current = null;
    };
  }, [label]);
}

export const reportContext = (path: string) =>
  [path, current, `${Device.modelName ?? '?'} ${Platform.OS} ${Platform.Version}`, Constants.expoConfig?.version].filter(Boolean).join(' · ');
