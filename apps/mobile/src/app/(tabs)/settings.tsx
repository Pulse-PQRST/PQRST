// F9 9-5 설정 — 바로 적용(저장 버튼 없음). 계정 · 학습 · 알림 · 앱
//   학습 설정은 계정(DB)에 저장 (plan.md §12-C #10): 출제량·쉬운 단어 가리기 → profiles, 학습 언어·순서·레벨 → user_languages
//   토글: 자동 저장 · 복습 알림 / 슬라이더: 출제량 5~30(5 단위, §12-E) / 세부 메뉴는 바텀시트
//   알림: '알림 시간'(자동 + 직접 추가) · '알림 받지 않을 시간'(기본 없음) — §12-D
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { type ReactNode, useEffect, useState } from 'react';
import { Alert, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { DragList } from '@/components/DragList';
import { moveItem, QuizSizeSlider } from '@/components/NativeControls';
import { QuietSheet, TimesSheet } from '@/components/NotificationSheets';
import { Button, Checkbox, Chip, ErrorText, Icon, ListItem, Radio, Sheet, T, Toggle, TopBar, useColors } from '@/components/ui';
import { logEvent, logSettingChanged } from '@/lib/events';
import { recentStudyTime, requestPermission } from '@/lib/notifications';
import { DEFAULT_STUDY_TIME, dailyTimes } from '@/lib/notify-plan';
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

type SheetKind = 'account' | 'langs' | 'level' | 'times' | 'quiet' | 'appLang' | null;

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
  // '최근 공부한 시간대 (자동)' 아래 — 계산된 시간만 ('22:00'), 퀴즈 기록이 없으면 비움
  const [autoLabel, setAutoLabel] = useState('');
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
        .then((p) => setOsNotify(p.granted || p.status === 'undetermined' ? true : false))
        .catch(() => {});
    check();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && check());
    return () => sub.remove();
  }, []);
  // 자동 줄의 시간 — '하루 N번'이 겹친 시간을 하나로 세도록 화면을 열 때도 불러옴
  useEffect(() => {
    recentStudyTime()
      .then((t) => setAutoLabel(t ?? ''))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (sheet === 'times')
      recentStudyTime()
        .then((t) => setAutoLabel(t ?? ''))
        .catch(() => {});
  }, [sheet]);

  const save = async (patch: Parameters<typeof update>[0]) => setError(await update(patch));
  const saveNs = (p: Partial<NotificationSettings>) => {
    for (const [k, v] of Object.entries(p)) logSettingChanged(`notification.${k}`, ns[k as keyof NotificationSettings], v);
    // study_time(v1 키)은 더 쓰지 않음 — times로 대신
    return save({ notification_settings: { ...ns, ...p, study_time: null } });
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

  const timesSub = [ns.auto_time ? '최근 공부한 시간대' : null, ...ns.times].filter(Boolean).join(' · ') || '없음';
  // '복습 알림' 아래 — 지금 상태: 꺼짐 / 기기 알림 꺼짐 / 하루 N번 (12/15: 고정 설명 대신)
  const dailyCount = dailyTimes(ns, autoLabel || DEFAULT_STUDY_TIME).length;
  const notifySub = !ns.enabled
    ? '꺼짐'
    : osNotify === false
      ? '아이폰 설정에서 알림이 꺼져 있어요'
      : dailyCount
        ? `하루 ${dailyCount}번`
        : '알림 시간이 없어요';
  const curLevel = selectedLangs.find((l) => l.lang === levelLang) ?? selectedLangs[0];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar title="설정" />
      {/* 탭 막대 아래 inset — TopBar가 첫 자식이라 react-native-screens가 못 켜줌 (ui.tsx Page 참고) */}
      <ScrollView contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
        {error && <ErrorText>{error}</ErrorText>}

        <Group title="계정">
          <Row
            title="로그인"
            sub={session.user.is_anonymous ? '익명 (기능 준비 중)' : (session.user.email ?? '')}
            onPress={() => setSheet('account')}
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
          <View style={[styles.row, { borderBottomColor: c.divider, flexDirection: 'column', alignItems: 'stretch' }]}>
            <T v="item">하루 문제 개수</T>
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

        {/* 웹은 로컬 알림 없음 (plan.md §11.1) */}
        {Platform.OS !== 'web' && (
        <Group title="알림">
          <Row
            title="복습 알림"
            sub={notifySub}
            right={<Toggle label="복습 알림" value={ns.enabled} onChange={toggleNotifications} />}
          />
          <Row title="알림 시간" sub={timesSub} onPress={() => setSheet('times')} />
          <Row
            title="알림 받지 않을 시간"
            sub={ns.quiet ? `${ns.quiet[0]}–${ns.quiet[1]}` : '없음'}
            onPress={() => setSheet('quiet')}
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

      <Sheet visible={sheet === 'account'} onClose={() => setSheet(null)} title="로그인">
        <T v="text">
          {session.user.is_anonymous
            ? '지금은 익명 계정으로 저장하고 있어요. 앱을 지우면 저장한 표현도 사라져요.'
            : `${session.user.email ?? ''} 계정으로 저장하고 있어요 (개발용 고정 계정).`}
        </T>
        <T v="caption">ID {session.user.id.slice(0, 8)}…</T>
        <Button title="닫기" kind="ghost" onPress={() => setSheet(null)} />
      </Sheet>

      {/* 학습 언어 (#5·#27): 온보딩 0-1과 같은 체크 목록. 고른 언어는 위에 순서대로, 오른쪽 ≡를 잡고 위아래로 끌어 순서 바꿈 */}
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

      {/* 레벨 (#6): 위에 언어 칩, 아래 레벨 목록 + 자동으로 맞추기 (§12-I ②) */}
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

      <TimesSheet
        visible={sheet === 'times'}
        onClose={() => setSheet(null)}
        autoTime={ns.auto_time}
        autoLabel={autoLabel}
        times={ns.times}
        onChange={(v) => saveNs({ ...v, skipped: false })}
      />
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
