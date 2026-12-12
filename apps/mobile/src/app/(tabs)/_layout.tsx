// 하단 탭: 홈 · 검토(F5) · 저장 목록(F9) · 설정 — 퀴즈(F6)·온보딩(F0)은 탭 밖 화면 (docs/questions.md)
// 검토 탭 배지 = 봐야 할 항목 수 (iOS 원격 푸시 대신, plan.md §7)
import { NativeTabs } from 'expo-router/native-tabs';

import { useInbox } from '@/lib/inbox';

export default function TabsLayout() {
  const { attentionCount } = useInbox();
  return (
    <NativeTabs>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>홈</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="review">
        <NativeTabs.Trigger.Label>검토</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="tray" />
        <NativeTabs.Trigger.Badge hidden={attentionCount === 0}>{String(attentionCount)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="library">
        <NativeTabs.Trigger.Label>저장 목록</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="books.vertical" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>설정</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
