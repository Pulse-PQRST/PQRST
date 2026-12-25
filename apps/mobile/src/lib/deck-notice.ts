// 온보딩에서 기본 덱을 추가하지 못했으면 홈에서 토스트 한 번
//   덱은 계정을 만든 직후에 넣는데 그때 화면이 바로 탭으로 바뀌어서, 기기에 적어 두었다가 홈에서 알린다
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

import { useToast } from '@/components/ui';
import { t } from '@/i18n';

import { languageOf } from './profile';

const KEY = 'deck_notice.failed_langs';

/** 추가하지 못한 언어를 남긴다. 비어 있으면 전에 남긴 것을 지운다 */
export async function saveDeckFailure(langs: string[]): Promise<void> {
  if (langs.length) await AsyncStorage.setItem(KEY, JSON.stringify(langs));
  else await AsyncStorage.removeItem(KEY);
}

/** 읽으면 지운다 — 토스트는 한 번만 */
export async function takeDeckFailure(): Promise<string[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return [];
  await AsyncStorage.removeItem(KEY);
  try {
    const langs = JSON.parse(raw);
    return Array.isArray(langs) ? langs : [];
  } catch {
    return [];
  }
}

export function useDeckNotice() {
  const { show } = useToast();
  const checkedOnce = useRef(false);
  const check = useCallback(() => {
    checkedOnce.current = true;
    takeDeckFailure()
      .then((langs) => {
        if (langs.length) show(t.decks.failedToast(langs.map((l) => languageOf(l)?.label ?? l).join(' · ')), 'error');
      })
      .catch(() => {});
  }, [show]);
  useFocusEffect(check);
  // 온보딩에서 탭으로 막 바뀌었을 때는 포커스 효과가 안 돌 수 있다 (홈의 loadOnFocus와 같은 처리)
  useEffect(() => {
    if (!checkedOnce.current) check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
