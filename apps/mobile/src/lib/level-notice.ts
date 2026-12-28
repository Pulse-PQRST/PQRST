// 적응형 레벨이 바뀌었으면 토스트 한 번 — "영어 레벨을 초급 → 중급으로 바꿨어요 · 설정에서 바꿀 수 있어요"
//   레벨은 퀴즈 세션 완료(complete_quiz_session → evaluate_level)에서 바뀌고 level_changed 이벤트가 남는다.
//   홈에 들어올 때·앱이 앞으로 올 때 마지막으로 본 이벤트 뒤의 자동 변경을 확인 (기기에 마지막 id만 기억)
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState } from 'react-native';

import { useToast } from '@/components/ui';
import { t } from '@/i18n';

import { useProfile } from './profile';
import { languageOf, levelLabel } from './languages';
import { supabase } from './supabase';

const KEY = 'level_notice.last_event_id';

/** 로그아웃·계정 삭제 때. 남겨 두면 다음에 로그인한 계정의 옛 변경을 방금 바뀐 것처럼 알린다 */
export const forgetLevelNotice = () => AsyncStorage.removeItem(KEY);

function levelNoticeText(p: { lang: string; from: string; to: string }): string {
  const name = languageOf(p.lang)?.label ?? p.lang;
  return t.lang.levelChanged(name, levelLabel(p.from), levelLabel(p.to));
}

export function useLevelNotice() {
  const { show } = useToast();
  const { refresh } = useProfile();

  const check = useCallback(async () => {
    const saved = await AsyncStorage.getItem(KEY).catch(() => null);
    const last = Number(saved ?? 0);
    const { data, error } = await supabase
      .from('events')
      .select('id, props')
      .eq('name', 'level_changed')
      .eq('props->>reason', 'auto')
      .gt('id', last)
      .order('id', { ascending: false })
      .limit(1);
    const row = data?.[0] as { id: number; props: { lang: string; from: string; to: string } } | undefined;
    if (error || (!row && saved !== null)) return;
    await AsyncStorage.setItem(KEY, String(row?.id ?? 0)).catch(() => {});
    // 새로 깔았거나 새 기기, 막 로그인한 계정: 옛 변경은 알리지 않고 어디까지 있었는지만 적는다
    if (!row || saved === null) return;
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
