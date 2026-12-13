// 적응형 레벨이 바뀌었으면 토스트 한 번 (plan.md §12-I ②) — "영어 레벨을 초급 → 중급으로 바꿨어요 · 설정에서 바꿀 수 있어요"
//   레벨은 퀴즈 세션 완료(complete_quiz_session → evaluate_level)에서 바뀌고 level_changed 이벤트가 남는다.
//   홈에 들어올 때·앱이 앞으로 올 때 마지막으로 본 이벤트 뒤의 자동 변경을 확인 (기기에 마지막 id만 기억)
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState } from 'react-native';

import { useToast } from '@/components/ui';

import { languageOf, levelLabel, useProfile } from './profile';
import { supabase } from './supabase';

const KEY = 'level_notice.last_event_id';

export function levelNoticeText(p: { lang: string; from: string; to: string }): string {
  const name = languageOf(p.lang)?.label ?? p.lang;
  return `${name} 레벨을 ${levelLabel(p.from)} → ${levelLabel(p.to)}으로 바꿨어요 · 설정에서 바꿀 수 있어요`;
}

export function useLevelNotice() {
  const { show } = useToast();
  const { refresh } = useProfile();

  const check = useCallback(async () => {
    const last = Number((await AsyncStorage.getItem(KEY).catch(() => null)) ?? 0);
    const { data } = await supabase
      .from('events')
      .select('id, props')
      .eq('name', 'level_changed')
      .eq('props->>reason', 'auto')
      .gt('id', last)
      .order('id', { ascending: false })
      .limit(1);
    const row = data?.[0] as { id: number; props: { lang: string; from: string; to: string } } | undefined;
    if (!row) return;
    await AsyncStorage.setItem(KEY, String(row.id)).catch(() => {});
    show(levelNoticeText(row.props));
    refresh(); // 설정 화면 레벨 표시
  }, [show, refresh]);

  useFocusEffect(
    useCallback(() => {
      check().catch(() => {});
      const sub = AppState.addEventListener('change', (s) => s === 'active' && check().catch(() => {}));
      return () => sub.remove();
    }, [check]),
  );
}
