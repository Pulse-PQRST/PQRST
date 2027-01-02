// 하단 탭 (임시 웹앱) — NativeTabs는 웹에서 꾸밈 없는 단추로 위에 떠서, 앱과 같은 자리에 직접 그린 막대를 둔다
import { Tabs } from 'expo-router/js-tabs';
import { SymbolView } from 'expo-symbols';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from '@/components/ui';
import { t } from '@/i18n';
import { useInbox } from '@/lib/inbox';

const icon = (web: 'home' | 'menu_book' | 'settings') =>
  function TabIcon({ color }: { color: ColorValue }) {
    return <SymbolView name={{ web }} size={24} tintColor={color} />;
  };

export default function TabsLayout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { attentionCount } = useInbox();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.text,
        tabBarInactiveTintColor: c.hint,
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.divider, height: 56 + insets.bottom, paddingBottom: insets.bottom },
        tabBarLabelPosition: 'below-icon',
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t.tabs.home,
          tabBarIcon: icon('home'),
          tabBarBadge: attentionCount || undefined,
          tabBarBadgeStyle: { backgroundColor: c.error, color: c.bg },
        }}
      />
      <Tabs.Screen name="library" options={{ title: t.tabs.library, tabBarIcon: icon('menu_book') }} />
      <Tabs.Screen name="settings" options={{ title: t.tabs.settings, tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}
