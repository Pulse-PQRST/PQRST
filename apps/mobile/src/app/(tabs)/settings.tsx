// F9 9-5 설정 — 바로 적용(저장 버튼 없음). 계정 · 학습 · 알림 · 앱
//   학습 설정은 계정(DB)에 저장: 출제량·쉬운 단어 가리기·학습 전 검토 안내 → profiles, 학습 언어·순서·레벨 → user_languages
//   토글: 자동 저장 · 학습 전 검토 안내 · 복습 알림 · Streak 지키기 / 슬라이더: 출제량 5~30 · 하루 알림 2~5 / 세부 메뉴는 바텀시트
//   알림(12/17 개편): '하루 알림 횟수'(상한) · '방해 금지 시간'(기본 23:00~08:00) · 'Streak 지키기 알림' — 시각은 앱이 계산
//   계정(피드백 8번): 익명 계정에 이메일을 연결하면 같은 기록이 이메일 계정으로 백업됨
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { type ReactNode, useEffect, useState } from 'react';
import { Alert, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { DragList } from '@/components/DragList';
import { moveItem, QuizSizeSlider } from '@/components/NativeControls';
import { EmailCodeForm } from '@/components/EmailLink';
import { DailyCountSlider, QuietSheet } from '@/components/NotificationSheets';
import { Button, Checkbox, Chip, ErrorText, Icon, ListItem, Radio, Sheet, T, Toggle, TopBar, useColors } from '@/components/ui';
import { logEvent, logSettingChanged } from '@/lib/events';
import { requestPermission } from '@/lib/notifications';
import { usePrefs } from '@/lib/prefs';
import {
  LANGUAGES,
  LEVEL_UNKNOWN,
  LEVELS,
  languageOf,
  learningLangs,
  levelLabel,
  type NotificationSettings,
  type UserLanguage,
  useProfile,
} from '@/lib/profile';
import { useSession } from '@/lib/session';

type SheetKind = 'account' | 'langs' | 'level' | 'quiet' | 'appLang' | null;

/** 기기 알림이 꺼져 있을 때 — 플랫폼마다 설정 앱 이름 */
const OS_OFF = Platform.OS === 'android' ? '휴대폰 설정에서 알림이 꺼져 있어요' : '아이폰 설정에서 알림이 꺼져 있어요';

/** '영어 중급' · 자동이면 '영어 자동(입문)' */
function levelText(l: UserLanguage): string {
  const name = languageOf(l.lang)?.label ?? l.lang;
  return l.level_auto ? `${name} 자동(${levelLabel(l.level)})` : `${name} ${levelLabel(l.level)}`;
}

export default function Settings() {
  const c = useColors();
  const session = useSession();
  const { profile, languages, update, saveLanguages, setLevel } = useProfile();
  const { prefs, setPrefs } = usePrefs();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [error, setError] = useState<string | null>(null);
  const [levelLang, setLevelLang] = useState<string | null>(profile.target_lang);
  const ns = profile.notification_settings;
  const langs = learningLangs(languages, profile.target_lang);
  const unpicked = LANGUAGES.filter((l) => !langs.includes(l.code));
  const selectedLangs = langs.map((code) => languages.find((l) => l.lang === code) ?? { lang: code, level: 'A1', level_auto: false, level_changed_at: null, position: 0 });

  // 기기(iOS) 알림 권한 — 설정 앱에서 바꾸고 돌아올 수 있어 앞으로 올 때마다 다시 봄. null = 아직 모름·웹
  const [osNotify, setOsNotify] = useState<boolean | null>(null);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const check = () =>
      Notifications.getPermissionsAsync()
        .then((p) => setOsNotify(p.granted || p.status === 'undetermined'))
        .catch(() => {});
    check();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && check());
    return () => sub.remove();
  }, []);
  const save = async (patch: Parameters<typeof update>[0]) => setError(await update(patch));
  const saveNs = (p: Partial<NotificationSettings>) => {
    for (const [k, v] of Object.entries(p)) logSettingChanged(`notification.${k}`, ns[k as keyof NotificationSettings], v);
    return save({ notification_settings: { ...ns, ...p } });
  };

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

  const setLangs = async (next: string[]) => {
    if (!next.length) return; // 1개 이상
    logSettingChanged('learning_langs', langs, next);
    setError(await saveLanguages(next.map((lang) => ({ lang }))));
  };

  const pickLevel = async (lang: string, code: string) => {
    const unknown = code === LEVEL_UNKNOWN.code;
    const before = languages.find((l) => l.lang === lang);
    const level = unknown ? (before?.level ?? 'A1') : code;
    const err = await setLevel(lang, level, unknown);
    setError(err);
    if (!err && before && (before.level !== level || before.level_auto !== unknown)) {
      logEvent('level_changed', { lang, from: before.level, to: level, reason: 'manual', auto: unknown });
    }
  };

  // '복습 알림' 아래 — 지금 상태: 꺼짐 / 기기 알림 꺼짐 / 하루 최대 N번
  const osOff = ns.enabled && osNotify === false;
  const notifySub = !ns.enabled ? '꺼짐' : osOff ? OS_OFF : `하루 최대 ${ns.daily_count}번 · 평소 공부하는 시간에 맞춰요`;
  const curLevel = selectedLangs.find((l) => l.lang === levelLang) ?? selectedLangs[0];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar title="설정" />
      {/* 탭 막대 아래 inset — TopBar가 첫 자식이라 react-native-screens가 못 켜줌 (ui.tsx Page 참고) */}
      <ScrollView contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
        {error && <ErrorText>{error}</ErrorText>}

        <Group title="계정">
          <Row
            title="이메일 연결"
            sub={
              session.user.is_anonymous
                ? '연결 안 됨 · 연결하면 학습 기록이 백업돼요'
                : `${session.user.email ?? ''} · 백업 중`
            }
            onPress={() => setSheet('account')}
            last
          />
        </Group>

        <Group title="학습">
          <Row
            title="자동 저장"
            sub="공유하면 추천 표현·뜻으로 바로 저장"
            right={
              <Toggle
                label="자동 저장"
                value={profile.auto_save}
                onChange={(v) => {
                  logSettingChanged('auto_save', profile.auto_save, v);
                  save({ auto_save: v });
                }}
              />
            }
          />
          <Row
            title="학습 전 검토 안내"
            sub="검토할 표현이 남아 있으면 학습 시작 전에 알려드려요"
            right={
              <Toggle
                label="학습 전 검토 안내"
                value={profile.review_reminder}
                onChange={(v) => {
                  logSettingChanged('review_reminder', profile.review_reminder, v);
                  save({ review_reminder: v });
                }}
              />
            }
          />
          <View style={[styles.row, { borderBottomColor: c.divider, flexDirection: 'column', alignItems: 'stretch' }]}>
            <T v="item">하루 문제 개수</T>
            <T v="caption">오늘 이만큼 풀면 연속 학습(Streak)이 이어져요</T>
            <QuizSizeSlider value={prefs.quizSize} onCommit={(v) => setPrefs({ quizSize: v }).then(setError)} />
          </View>
          <Row
            title="학습 언어"
            sub={langs.map((x) => languageOf(x)?.label ?? x).join(' · ')}
            onPress={() => setSheet('langs')}
          />
          <Row
            title="레벨"
            sub={selectedLangs.map(levelText).join(' · ')}
            onPress={() => {
              setLevelLang(profile.target_lang ?? langs[0]);
              setSheet('level');
            }}
          />
        </Group>

        {/* 웹은 로컬 알림 없음 */}
        {Platform.OS !== 'web' && (
        <Group title="알림">
          <Row
            title="복습 알림"
            sub={notifySub}
            right={<Toggle label="복습 알림" value={ns.enabled} onChange={toggleNotifications} />}
          />
          {osOff && (
            <View style={[styles.row, { borderBottomColor: c.divider }]}>
              <Button title="설정 열기" kind="secondary" style={{ flex: 1 }} onPress={() => Linking.openSettings()} />
            </View>
          )}
          <View style={[styles.row, { borderBottomColor: c.divider, flexDirection: 'column', alignItems: 'stretch' }]}>
            <T v="item">하루 알림 횟수</T>
            <T v="caption">하루 최대 횟수예요. 학습한 날은 더 적게 가요</T>
            <DailyCountSlider value={ns.daily_count} onCommit={(v) => saveNs({ daily_count: v, skipped: false })} />
          </View>
          <Row title="방해 금지 시간" sub={`${ns.quiet[0]}–${ns.quiet[1]}`} onPress={() => setSheet('quiet')} />
          <Row
            title="Streak 지키기 알림"
            sub="3일 이상 이어 온 날, 아직 학습 전이면 밤에 알려드려요"
            right={
              <Toggle label="Streak 지키기 알림" value={ns.streak_nudge} onChange={(v) => saveNs({ streak_nudge: v })} />
            }
            last
          />
        </Group>
        )}

        <Group title="앱">
          <Row title="앱 언어 (Language)" sub="한국어" onPress={() => setSheet('appLang')} last />
        </Group>

        <T v="tiny" style={{ textAlign: 'center' }}>
          PQRST {Constants.expoConfig?.version ?? ''} ({String(Constants.expoConfig?.extra?.appVariant ?? '')})
        </T>
      </ScrollView>

      <Sheet visible={sheet === 'account'} onClose={() => setSheet(null)} title="이메일 연결">
        {session.user.is_anonymous ? (
          <>
            <T v="text">
              지금은 이메일 없이 쓰고 있어서 앱을 지우면 기록이 사라져요. 이메일을 연결하면 학습 기록이 백업되고, 앱을 다시
              깔거나 기기를 바꿔도 같은 이메일로 불러올 수 있어요.
            </T>
            <EmailCodeForm
              mode="link"
              onDone={(email) => {
                logEvent('setting_changed', { key: 'email_linked', from: null, to: 'linked' });
                setSheet(null);
                setError(null);
                Alert.alert('이메일을 연결했어요', `${email}로 학습 기록이 백업돼요.`);
              }}
            />
          </>
        ) : (
          <>
            <T v="text">{session.user.email ?? ''} 계정에 학습 기록이 백업되고 있어요.</T>
            <T v="caption">앱을 다시 깔거나 기기를 바꾸면 처음 화면의 “이메일로 불러오기”로 들어오세요.</T>
            <Button title="닫기" kind="ghost" onPress={() => setSheet(null)} />
          </>
        )}
        <T v="caption">ID {session.user.id.slice(0, 8)}…</T>
      </Sheet>

      {/* 학습 언어: 온보딩 0-1과 같은 체크 목록. 고른 언어는 위에 순서대로, 오른쪽 ≡를 끌어 순서 바꿈 */}
      <Sheet visible={sheet === 'langs'} onClose={() => setSheet(null)} title="학습 언어">
        <View>
          <DragList
            items={langs}
            keyOf={(code) => code}
            accessibilityLabelOf={(code) => languageOf(code)?.label ?? code}
            onMove={(from, to) => setLangs(moveItem(langs, from, to))}
            renderItem={(code, i) => {
              const l = languageOf(code);
              const last = langs.length === 1; // 1개 이상 — 마지막 하나는 못 뺌
              return (
                <ListItem
                  title={l ? `${l.flag}  ${l.label}` : code}
                  sub={l?.native}
                  selected
                  divider={i < langs.length - 1 || unpicked.length > 0}
                  onPress={last ? undefined : () => setLangs(langs.filter((x) => x !== code))}
                  right={<Checkbox checked />}
                />
              );
            }}
          />
          {unpicked.map((l, i) => (
            <ListItem
              key={l.code}
              title={`${l.flag}  ${l.label}`}
              sub={l.native}
              selected={false}
              divider={i < unpicked.length - 1}
              onPress={() => setLangs([...langs, l.code])}
              right={
                <>
                  <Checkbox checked={false} />
                  {/* 핸들 자리(44 = gap 12 + 32) — 체크박스 줄을 맞추고, 오른쪽 끝까지 눌리게 행 안에 둠 */}
                  <View style={{ width: 32 }} />
                </>
              }
            />
          ))}
        </View>
        <T v="caption">1개 이상 선택해주세요. ≡를 끌어 순서를 바꿀 수 있어요</T>
      </Sheet>

      {/* 레벨: 위에 언어 칩, 아래 레벨 목록 + 자동으로 맞추기 */}
      <Sheet visible={sheet === 'level'} onClose={() => setSheet(null)} title="레벨">
        {selectedLangs.length > 1 && (
          <View style={styles.chips}>
            {selectedLangs.map((l) => (
              <Chip
                key={l.lang}
                label={`${languageOf(l.lang)?.flag ?? ''} ${languageOf(l.lang)?.label ?? l.lang}`}
                selected={l.lang === curLevel?.lang}
                onPress={() => setLevelLang(l.lang)}
              />
            ))}
          </View>
        )}
        {curLevel && (
          <>
            <ListItem
              title="자동으로 맞추기"
              sub="퀴즈 결과를 보고 한 단계씩 맞춰요"
              right={
                <Toggle
                  label="자동으로 맞추기"
                  value={curLevel.level_auto}
                  onChange={(v) => pickLevel(curLevel.lang, v ? LEVEL_UNKNOWN.code : curLevel.level)}
                />
              }
            />
            <View>
              {LEVELS.map((l, i) => {
                const selected = !curLevel.level_auto && l.code === curLevel.level;
                return (
                  <ListItem
                    key={l.code}
                    title={l.label}
                    sub={curLevel.level_auto && l.code === curLevel.level ? `${l.sub} · 지금 (자동)` : l.sub}
                    selected={selected}
                    divider={i < LEVELS.length - 1}
                    right={<Radio selected={selected} />}
                    onPress={() => pickLevel(curLevel.lang, l.code)}
                  />
                );
              })}
            </View>
            <T v="caption">레벨을 직접 고르면 자동으로 맞추기는 꺼져요</T>
          </>
        )}
      </Sheet>

      <QuietSheet visible={sheet === 'quiet'} onClose={() => setSheet(null)} quiet={ns.quiet} onChange={(q) => saveNs({ quiet: q })} />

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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
