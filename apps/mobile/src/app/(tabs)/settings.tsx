// F9 9-5 설정 — 설정값은 화살표 왼쪽 우측정렬 · 프로필 블록 분리('로그인 및 프로필') · 메뉴 그룹 간격 넓힘
//   학습 언어·레벨 변경, 자동 저장, 알림(켜기·학습 시간·재촉 시간). '알림 받지 않을 시간' 설정은 없음 (밤 23~8시 고정)
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { type ReactNode, useState } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';

import { Body, Chevron, Small, Sub, Title, useColors } from '@/components/ui';
import { requestPermission } from '@/lib/notifications';
import { LANGUAGES, LEVELS, languageOf, type NotificationSettings, useProfile } from '@/lib/profile';
import { useSession } from '@/lib/session';

const STUDY_TIMES = ['08:00', '12:30', '19:00', '20:00', '21:30', '22:00'];
const NUDGE_TIMES = ['20:00', '21:00', '22:00'];

function pick(title: string, options: string[], onPick: (i: number) => void) {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, options: [...options, '취소'], cancelButtonIndex: options.length },
      (i) => {
        if (i < options.length) onPick(i);
      },
    );
  } else {
    Alert.alert(title, undefined, [
      ...options.map((o, i) => ({ text: o, onPress: () => onPick(i) })),
      { text: '취소', style: 'cancel' as const },
    ]);
  }
}

export default function Settings() {
  const c = useColors();
  const session = useSession();
  const { profile, update } = useProfile();
  const [error, setError] = useState<string | null>(null);
  const ns = profile.notification_settings;

  const save = async (patch: Parameters<typeof update>[0]) => setError(await update(patch));
  const saveNs = (p: Partial<NotificationSettings>) => save({ notification_settings: { ...ns, ...p } });

  const toggleNotifications = async (on: boolean) => {
    if (on) {
      const perm = await Notifications.getPermissionsAsync();
      const granted = perm.granted || (perm.canAskAgain && (await requestPermission()));
      if (!granted) {
        Alert.alert('알림이 꺼져 있어요', '설정 앱에서 알림을 허용해 주세요.', [
          { text: '닫기', style: 'cancel' },
          { text: '설정 열기', onPress: () => Linking.openSettings() },
        ]);
        return;
      }
    }
    saveNs({ enabled: on });
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen}>
      <Title>설정</Title>
      {error && <Small style={{ color: c.danger }}>{error}</Small>}

      <Group title="학습">
        <Item
          label="학습 언어"
          value={`${languageOf(profile.target_lang)?.flag ?? ''} ${languageOf(profile.target_lang)?.label ?? '미설정'}`}
          onPress={() =>
            pick(
              '학습 언어',
              LANGUAGES.map((l) => `${l.flag} ${l.label}`),
              (i) => save({ target_lang: LANGUAGES[i].code }),
            )
          }
        />
        <Item
          label="레벨"
          value={`${LEVELS.find((l) => l.code === profile.level)?.label ?? ''} ${profile.level}`}
          onPress={() =>
            pick(
              '레벨',
              LEVELS.map((l) => `${l.label} (${l.code})`),
              (i) => save({ level: LEVELS[i].code }),
            )
          }
        />
        <Item
          label="자동 저장"
          sub="분석이 끝나면 추천 표현을 바로 저장해요"
          right={<Switch value={profile.auto_save} onValueChange={(v) => save({ auto_save: v })} />}
        />
      </Group>

      <Group title="알림">
        <Item label="복습 알림" right={<Switch value={ns.enabled} onValueChange={toggleNotifications} />} />
        {ns.enabled && (
          <>
            <Item
              label="학습 시간"
              value={ns.study_time ?? '자동'}
              onPress={() =>
                pick('학습 시간', ['자동 (최근 학습 시간)', ...STUDY_TIMES], (i) =>
                  saveNs({ study_time: i === 0 ? null : STUDY_TIMES[i - 1], skipped: i === 0 }),
                )
              }
            />
            <Item
              label="재촉 알림"
              value={ns.nudge_time}
              onPress={() => pick('재촉 알림', NUDGE_TIMES, (i) => saveNs({ nudge_time: NUDGE_TIMES[i] }))}
            />
            <Small style={{ paddingHorizontal: 4 }}>밤 11시부터 아침 8시까지는 알림을 보내지 않아요.</Small>
          </>
        )}
      </Group>

      <Group title="로그인 및 프로필">
        <Item
          label="계정"
          value={session.user.is_anonymous ? '익명' : (session.user.email ?? '')}
          sub={`ID ${session.user.id.slice(0, 8)}… · 앱을 지우면 저장한 표현도 사라져요`}
        />
      </Group>

      <Group title="앱 정보">
        <Item
          label="버전"
          value={`${Constants.expoConfig?.version ?? ''} (${String(Constants.expoConfig?.extra?.appVariant ?? '')})`}
        />
      </Group>
    </ScrollView>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.group}>
      <Small style={{ paddingHorizontal: 4 }}>{title}</Small>
      <View style={[styles.groupBody, { backgroundColor: c.card }]}>{children}</View>
    </View>
  );
}

function Item({
  label,
  value,
  sub,
  right,
  onPress,
}: {
  label: string;
  value?: string;
  sub?: string;
  right?: ReactNode;
  onPress?: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.item, pressed && onPress && { opacity: 0.6 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Body>{label}</Body>
        {sub && <Sub style={{ fontSize: 13 }}>{sub}</Sub>}
      </View>
      {/* 설정값은 화살표 왼쪽에 우측정렬 */}
      {value !== undefined && <Text style={[styles.value, { color: c.sub }]}>{value}</Text>}
      {right}
      {onPress && <Chevron />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 20, gap: 28 },
  group: { gap: 6 },
  groupBody: { borderRadius: 12, overflow: 'hidden' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 50,
  },
  value: { fontSize: 16, textAlign: 'right' },
});
