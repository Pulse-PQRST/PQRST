// 탭을 열 때와 앱으로 돌아올 때 프로필을 새로 불러온다
//   다른 기기에서 바꾼 언어·난이도·설정이 보이고, 계정을 지웠으면 이 기기도 로그아웃된다. 홈은 숫자와 같이 직접 부른다
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState } from 'react-native';

import { useProfile } from './profile';

export function useFreshProfile() {
  const { refresh } = useProfile();
  useFocusEffect(
    useCallback(() => {
      refresh();
      const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
      return () => sub.remove();
    }, [refresh]),
  );
}
