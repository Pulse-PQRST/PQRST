// F9 9-5 설정 — 바로 적용(저장 버튼 없음). 계정 · 학습 · 알림 · 앱
//   토글: 자동 저장 · 복습 알림 / 슬라이더: 출제량(적게 10 · 보통 20 · 많이 30) / 세부 메뉴는 바텀시트
//   '알림 받지 않을 시간'은 MVP에서 23:00–08:00 고정 (보기만), 시간 추가(루틴)는 1개
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { type ReactNode, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  Button,
  Checkbox,
  ErrorText,
  Icon,
  ListItem,
  Radio,
  Sheet,
  T,
  Toggle,
  TopBar,
  useColors,
} from '@/components/ui';
import { requestPermission } from '@/lib/notifications';
import { QUIZ_SIZES, ROUTINE_TIMES, usePrefs } from '@/lib/prefs';
import {
  LANGUAGES,
  LEVEL_UNKNOWN,
  LEVELS,
  languageOf,
  learningLangs,
  levelLabel,
  type NotificationSettings,
  useProfile,
} from '@/lib/profile';
import { useSession } from '@/lib/session';

type SheetKind = 'account' | 'langs' | 'level' | 'times' | 'appLang' | null;

export default function Settings() {
  const c = useColors();
  const session = useSession();
  const { profile, update } = useProfile();
  const { prefs, setPrefs } = usePrefs();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [error, setError] = useState<string | null>(null);
  const ns = profile.notification_settings;
  const langs = learningLangs(prefs.learningLangs, profile.target_lang);
  const size = QUIZ_SIZES.find((q) => q.value === prefs.quizSize) ?? QUIZ_SIZES[1];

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

  const toggleLang = (code: string) => {
    const next = langs.includes(code) ? langs.filter((x) => x !== code) : [...langs, code];
    if (!next.length) return; // 1개 이상
    const ordered = LANGUAGES.map((l) => l.code).filter((x) => next.includes(x));
    setPrefs({ learningLangs: ordered });
    if (!ordered.includes(profile.target_lang ?? '')) save({ target_lang: ordered[0] });
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar title="설정" />
      <ScrollView contentContainerStyle={styles.content}>
        {error && <ErrorText>{error}</ErrorText>}

        <Group title="계정">
          <Row
            title="로그인"
            sub={session.user.is_anonymous ? '익명으로 쓰는 중 · 정식 로그인은 준비 중' : (session.user.email ?? '')}
            onPress={() => setSheet('account')}
          />
        </Group>

        <Group title="학습">
          <Row
            title="자동 저장"
            sub="공유하면 추천 표현·뜻으로 바로 저장"
            right={<Toggle label="자동 저장" value={profile.auto_save} onChange={(v) => save({ auto_save: v })} />}
          />
          <View style={[styles.row, { borderBottomColor: c.divider, flexDirection: 'column', alignItems: 'stretch' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <T v="item" style={{ flex: 1 }}>
                출제량
              </T>
              <T v="meta" style={{ fontSize: 13 }}>
                {size.label} · {size.value}
              </T>
            </View>
            <Stepper value={prefs.quizSize} onChange={(v) => setPrefs({ quizSize: v })} />
          </View>
          <Row
            title="학습 언어"
            sub={langs.map((x) => languageOf(x)?.label ?? x).join(' · ')}
            onPress={() => setSheet('langs')}
          />
          <Row title="레벨" sub={levelLabel(profile.level)} onPress={() => setSheet('level')} />
        </Group>

        <Group title="알림">
          <Row
            title="복습 알림"
            sub="최근 공부한 시간대 + 미학습 시 21시"
            right={<Toggle label="복습 알림" value={ns.enabled} onChange={toggleNotifications} />}
          />
          <Row
            title="알림 받지 않을 시간 · 시간 추가"
            sub={`${ns.quiet[0]}–${ns.quiet[1]} · ${ns.study_time ? `루틴 ${ns.study_time}` : '루틴 없음'}`}
            onPress={() => setSheet('times')}
          />
        </Group>

        <Group title="앱">
          <Row title="◍  앱 언어 (Language)" sub="한국어" onPress={() => setSheet('appLang')} last />
        </Group>

        <T v="tiny" style={{ textAlign: 'center' }}>
          jupjup {Constants.expoConfig?.version ?? ''} ({String(Constants.expoConfig?.extra?.appVariant ?? '')})
        </T>
      </ScrollView>

      <Sheet visible={sheet === 'account'} onClose={() => setSheet(null)} title="로그인">
        <T v="text">지금은 익명 계정으로 저장하고 있어요. 앱을 지우면 저장한 표현도 사라져요.</T>
        <T v="caption">ID {session.user.id.slice(0, 8)}…</T>
        <Button title="닫기" kind="ghost" onPress={() => setSheet(null)} />
      </Sheet>

      <Sheet visible={sheet === 'langs'} onClose={() => setSheet(null)} title="학습 언어">
        <View>
          {LANGUAGES.map((l, i) => (
            <ListItem
              key={l.code}
              title={l.label}
              sub={l.code === profile.target_lang ? `${l.native} · 지금 공부 중` : l.native}
              selected={langs.includes(l.code)}
              divider={i < LANGUAGES.length - 1}
              onPress={() => toggleLang(l.code)}
              right={<Checkbox checked={langs.includes(l.code)} />}
            />
          ))}
        </View>
        <T v="caption">1개 이상 골라주세요 · 지금 공부할 언어는 홈 오른쪽 위에서 바꿔요</T>
      </Sheet>

      <Sheet visible={sheet === 'level'} onClose={() => setSheet(null)} title="레벨">
        <View>
          {[...LEVELS, LEVEL_UNKNOWN].map((l, i, all) => {
            const selected = l.code === profile.level;
            return (
              <ListItem
                key={l.code}
                title={l.label}
                sub={l.sub}
                selected={selected}
                divider={i < all.length - 1}
                right={<Radio selected={selected} />}
                onPress={() => {
                  save({ level: l.code === LEVEL_UNKNOWN.code ? 'A1' : l.code });
                  setSheet(null);
                }}
              />
            );
          })}
        </View>
      </Sheet>

      <Sheet visible={sheet === 'times'} onClose={() => setSheet(null)} title="알림 받지 않을 시간 · 시간 추가">
        <View style={{ gap: 4 }}>
          <T v="label">알림 받지 않을 시간</T>
          <T v="text">
            {ns.quiet[0]}–{ns.quiet[1]} (밤에는 보내지 않아요)
          </T>
        </View>
        <View style={{ gap: 12 }}>
          <T v="label">매일 이 시간에도 알림 (루틴)</T>
          <View style={styles.timeGrid}>
            {ROUTINE_TIMES.map((t) => (
              <View key={t} style={styles.timeCell}>
                <Button
                  title={t}
                  kind={ns.study_time === t ? 'primary' : 'secondary'}
                  onPress={() => saveNs({ study_time: ns.study_time === t ? null : t, skipped: ns.study_time === t })}
                />
              </View>
            ))}
          </View>
          <T v="caption">다시 누르면 루틴을 빼요. 루틴이 없으면 최근 공부한 시간대에 알려드려요</T>
        </View>
      </Sheet>

      <Sheet visible={sheet === 'appLang'} onClose={() => setSheet(null)} title="앱 언어 (Language)">
        <ListItem title="한국어" sub="Korean" divider={false} selected right={<Radio selected />} />
        <T v="caption">다른 언어는 준비 중이에요</T>
      </Sheet>
    </View>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <T v="tiny" style={{ fontWeight: '700' }}>
        {title}
      </T>
      <View>{children}</View>
    </View>
  );
}

function Row({
  title,
  sub,
  right,
  onPress,
  last,
}: {
  title: string;
  sub?: string;
  right?: ReactNode;
  onPress?: () => void;
  last?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: c.divider },
        last && { borderBottomWidth: 0 },
        pressed && onPress && { opacity: 0.6 },
      ]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <T v="item">{title}</T>
        {sub ? <T v="caption">{sub}</T> : null}
      </View>
      {right}
      {onPress && <Icon name="right" size={16} color={c.sub} />}
    </Pressable>
  );
}

/** 출제량 슬라이더 — 3칸(적게·보통·많이), 칸을 누르면 그 값 */
function Stepper({ value, onChange }: { value: 10 | 20 | 30; onChange: (v: 10 | 20 | 30) => void }) {
  const c = useColors();
  const idx = QUIZ_SIZES.findIndex((q) => q.value === value);
  return (
    <View style={{ gap: 4, marginTop: 12 }}>
      <View style={styles.track}>
        <View style={[styles.trackLine, { backgroundColor: c.line }]} />
        <View style={[styles.trackFill, { backgroundColor: c.inverse, width: `${idx * 50}%` }]} />
        {QUIZ_SIZES.map((q, i) => (
          <Pressable
            key={q.value}
            onPress={() => onChange(q.value)}
            accessibilityRole="adjustable"
            accessibilityLabel={`출제량 ${q.label} ${q.value}문제`}
            accessibilityState={{ selected: i === idx }}
            style={[styles.stop, { left: `${i * 50}%` }]}
          >
            {i === idx && <View style={[styles.knob, { backgroundColor: c.bg, borderColor: c.inverse }]} />}
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {QUIZ_SIZES.map((q) => (
          <T key={q.value} v="tiny" style={{ color: c.sub }}>
            {q.label}
          </T>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32, gap: 32 },
  row: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  track: { height: 44, justifyContent: 'center', marginHorizontal: 11 },
  trackLine: { position: 'absolute', left: 0, right: 0, height: 4, borderRadius: 999 },
  trackFill: { position: 'absolute', left: 0, height: 4, borderRadius: 999 },
  stop: { position: 'absolute', width: 44, height: 44, marginLeft: -22, alignItems: 'center', justifyContent: 'center' },
  knob: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  timeCell: { width: '31%', flexGrow: 1 },
});
