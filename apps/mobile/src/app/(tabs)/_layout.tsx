// 하단 탭 (WF/TabBar): 홈 · 저장 목록 · 설정. 검토 목록(F5)은 홈의 '검토할 표현' 버튼으로 들어가는 화면
// 아이콘: iOS sf · Android md. 웹은 NativeTabs가 글자 탭(radix)으로 그린다
// 원격 푸시가 없어서 분석이 끝난 표현 수는 홈 탭 배지로 알린다
import { NativeTabs } from 'expo-router/native-tabs';

import { useColors } from '@/components/ui';
import { useInbox } from '@/lib/inbox';
import { t } from '@/i18n';

export default function TabsLayout() {
  const c = useColors();
  const { attentionCount } = useInbox();
  return (
    <NativeTabs tintColor={c.text}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{t.tabs.home}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house" md="home" />
        {/* hidden={count === 0}이 시뮬레이터에서 '0'을 그대로 그려서 0이면 아예 안 넣는다 */}
        {attentionCount > 0 && <NativeTabs.Trigger.Badge>{String(attentionCount)}</NativeTabs.Trigger.Badge>}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="library">
        <NativeTabs.Trigger.Label>{t.tabs.library}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="books.vertical" md="menu_book" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>{t.tabs.settings}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
