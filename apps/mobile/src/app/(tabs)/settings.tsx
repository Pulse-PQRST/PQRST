// F9 9-5 설정 — 바로 적용(저장 버튼 없음). 계정 · 학습 · 알림 · 앱
//   학습 설정은 계정(DB)에 저장: 출제량·쉬운 단어 가리기·학습 전 검토 안내 → profiles, 학습 언어·순서·레벨 → user_languages
//   토글: 자동 저장 · 학습 전 검토 안내 · 복습 알림 · Streak 지키기 / 슬라이더: 출제량 5~30 · 하루 알림 2~5 / 세부 메뉴는 바텀시트
//   알림: 하루 알림 횟수(상한), 방해 금지 시간(기본 23:00~08:00), Streak 지키기 알림. 보내는 시각은 앱이 계산한다
//   계정: 익명 계정에 이메일을 연결하면 같은 기록이 이메일 계정으로 백업된다. 시트에 로그아웃(이메일 계정만), 맨 아래에 계정 삭제(확인 창 한 번)
//   연결된 앱: Claude에서 허용한 것. 하나도 없으면 줄이 안 보인다
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { FeedbackSheet } from '@/components/FeedbackSheet';
import { DailyCountSlider, QuietSheet } from '@/components/NotificationSheets';
import { AccountSheet } from '@/components/settings/AccountSheet';
import { ConnectedAppsSheet } from '@/components/settings/ConnectedAppsSheet';
import { ConsentSheet } from '@/components/settings/ConsentSheet';
import { LanguagesSheet } from '@/components/settings/LanguagesSheet';
import { LevelSheet } from '@/components/settings/LevelSheet';
import { ShortcutSheet } from '@/components/settings/ShortcutSheet';
import { QuizSizeSlider } from '@/components/StepSlider';
import { TagManager } from '@/components/Tags';
import { Button, Icon, ListItem, Radio, Sheet, T, Toggle, TopBar, useColors, useTabToastInset, useToast } from '@/components/ui';
import { t } from '@/i18n';
import { ask } from '@/lib/ask';
import { type ConnectedApp, fetchConnectedApps } from '@/lib/connected-apps';
import { useHapticsSetting } from '@/lib/haptics';
import { logSettingChanged } from '@/lib/events';
import { languageOf, learningLangs, levelLabel } from '@/lib/languages';
import { PRIVACY_URL } from '@/lib/legal';
import { NOTIFY_SUPPORTED, notifyPermission, requestPermission } from '@/lib/notifications';
import { useSaveSetting } from '@/lib/prefs';
import { learningRows, type NotificationSettings, type UserLanguage, useProfile } from '@/lib/profile';
import { useSession } from '@/lib/session';
import { dots } from '@/lib/text-match';
import { useFreshProfile } from '@/lib/use-fresh-profile';

type SheetKind = 'account' | 'apps' | 'langs' | 'level' | 'quiet' | 'appLang' | 'feedback' | 'tags' | 'consent' | 'shortcut' | null;

/** 기기 알림이 꺼져 있을 때 — 플랫폼마다 설정 앱 이름 */
const OS_OFF = Platform.select({
  android: t.settings.notifications.osOffAndroid,
  web: t.settings.notifications.osOffWeb,
  default: t.settings.notifications.osOffIos,
});

/** '영어 중급' · 자동이면 '영어 자동(입문)' */
function levelText(l: UserLanguage): string {
  const name = languageOf(l.lang)?.label ?? l.lang;
  const text = l.level_auto ? t.settings.learning.langLevelAuto(name, levelLabel(l.level)) : t.settings.learning.langLevel(name, levelLabel(l.level));
  // 언어가 많아 줄이 바뀔 때 한 언어의 난이도가 갈라지지 않게. iOS는 빈칸이 없어도 괄호 앞에서 줄을 바꾼다
  return text.replace(/ /g, '\u00a0').replace('(', '\u2060(');
}

export default function Settings() {
  const c = useColors();
  useTabToastInset();
  const session = useSession();
  const { profile, languages, update } = useProfile();
  useFreshProfile();
  const saveSetting = useSaveSetting();
  const haptics = useHapticsSetting();
  const [sheet, showSheet] = useState<SheetKind>(null);
  /** 저장하지 못한 이유. 시트가 열려 있으면 그 안에, 아니면 토스트로 */
  const [error, setError] = useState<string | null>(null);
  const sheetOpen = useRef(false);
  useEffect(() => {
    sheetOpen.current = sheet !== null;
  }, [sheet]);
  const toast = useToast();
  const setSheet = (next: SheetKind) => {
    setError(null);
    showSheet(next);
  };
  /** 기다리는 사이 다른 시트를 열었으면 그대로 둔다 */
  const closeIf = (kind: SheetKind) => showSheet((cur) => (cur === kind ? null : cur));
  /** 오류를 보이고, 저장됐는지 돌려준다 */
  const report = (err: string | null) => {
    if (err && !sheetOpen.current) toast.show(err, 'error');
    else setError(err);
    return !err;
  };
  const [apps, setApps] = useState<ConnectedApp[]>([]);
  const ns = profile.notification_settings;
  const langs = learningLangs(languages, profile.target_lang);

  // 기기(iOS) 알림 권한 — 설정 앱에서 바꾸고 돌아올 수 있어 앞으로 올 때마다 다시 봄. null = 아직 모름
  const [osNotify, setOsNotify] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () =>
      notifyPermission()
        .then((p) => setOsNotify(p.granted || p.undetermined))
        .catch(() => {});
    check();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && check());
    return () => sub.remove();
  }, []);
  // 연결된 앱 — 못 불러오면 전 목록을 그대로 둔다. 익명 계정은 연결할 수 없다
  const hasEmail = !session.user.is_anonymous;
  useFocusEffect(
    useCallback(() => {
      if (hasEmail) fetchConnectedApps().then(setApps).catch((e) => console.warn('connected apps', String(e)));
    }, [hasEmail]),
  );

  // 알림 설정은 한 묶음으로 저장된다 → 저장할 때의 값에 바꾼 것만 합친다 (화면의 값에 합치면 방금 바꾼 다른 설정이 되돌아간다)
  const saveNs = async (change: Partial<NotificationSettings> | ((now: NotificationSettings) => Partial<NotificationSettings>)) => {
    let before = ns;
    let p: Partial<NotificationSettings> = {};
    const err = await update((now) => {
      before = now.notification_settings;
      p = typeof change === 'function' ? change(before) : change;
      return { notification_settings: { ...before, ...p } };
    });
    const ok = report(err);
    if (ok) for (const [k, v] of Object.entries(p)) logSettingChanged(`notification.${k}`, before[k as keyof NotificationSettings], v);
    return ok;
  };

  const toggleNotifications = async (on: boolean) => {
    if (on) {
      const perm = await notifyPermission();
      const granted = perm.granted || (perm.canAsk && (await requestPermission()));
      // 웹에서는 설정 앱을 열 수 없다. 켠 것으로 저장하고 아래에 이유를 보여 준다
      if (Platform.OS === 'web') setOsNotify(granted);
      else if (!granted) {
        const n = t.settings.notifications;
        if (!(await ask(n.permissionTitle, n.permissionBody, n.openSettings, { cancel: t.common.close }))) return false;
        // 켠 것으로 먼저 저장한다. 설정 앱에서 허용하고 돌아오면 바로 예약되고, 허용하지 않으면 '기기 알림 꺼짐'으로 보인다
        const saved = await saveNs({ enabled: true });
        if (saved) Linking.openSettings();
        return saved;
      }
    }
    return saveNs({ enabled: on });
  };

  const accountTitle = session.user.is_anonymous ? t.settings.account.emailLink : t.settings.account.profile;
  // '복습 알림' 아래 — 지금 상태: 꺼짐 / 기기 알림 꺼짐 / 하루 최대 N번
  const osOff = ns.enabled && osNotify === false;
  const notifySub = !ns.enabled ? t.settings.notifications.off : osOff ? OS_OFF : t.settings.notifications.dailyMax(ns.daily_count);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar title={t.settings.title} />
      {/* 탭 막대 아래 inset — TopBar가 첫 자식이라 react-native-screens가 못 켜줌 (ui.tsx Page 참고) */}
      <ScrollView contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
        <Group title={t.settings.groups.account}>
          <Row
            title={accountTitle}
            sub={
              session.user.is_anonymous
                ? t.settings.account.notLinked
                : t.settings.account.backingUp(session.user.email ?? '')
            }
            onPress={() => setSheet('account')}
            last={!apps.length}
          />
          {apps.length > 0 && (
            <Row
              title={t.settings.apps.title}
              sub={dots(apps.map((a) => a.name))}
              onPress={() => setSheet('apps')}
              last
            />
          )}
        </Group>

        <Group title={t.settings.groups.learning}>
          <Row
            title={t.settings.learning.autoSave}
            sub={t.settings.learning.autoSaveSub}
            right={
              <Toggle
                label={t.settings.learning.autoSave}
                value={profile.auto_save}
                onChange={(v) => saveSetting('auto_save', v).then(report)}
              />
            }
          />
          <Row
            title={t.settings.learning.reviewReminder}
            sub={t.settings.learning.reviewReminderSub}
            right={
              <Toggle
                label={t.settings.learning.reviewReminder}
                value={profile.review_reminder}
                onChange={(v) => saveSetting('review_reminder', v).then(report)}
              />
            }
          />
          <View style={[styles.row, { borderBottomColor: c.divider, flexDirection: 'column', alignItems: 'stretch' }]}>
            <View style={{ gap: 4 }}>
              <T v="item">{t.common.quizSize}</T>
              <T v="caption">{t.settings.learning.quizSizeSub}</T>
            </View>
            <QuizSizeSlider value={profile.quiz_size} onCommit={(v) => saveSetting('quiz_size', v).then(report)} />
          </View>
          <Row
            title={t.settings.learning.langs}
            sub={dots(langs.map((x) => languageOf(x)?.label ?? x))}
            onPress={() => setSheet('langs')}
          />
          <Row
            title={t.settings.learning.level}
            sub={dots(learningRows(languages, profile.target_lang).map(levelText))}
            onPress={() => setSheet('level')}
          />
          {Platform.OS === 'web' && <Row title={t.settings.shortcut.title} sub={t.settings.shortcut.sub} onPress={() => setSheet('shortcut')} />}
          <Row title={t.tags.manage} sub={t.tags.manageSub} onPress={() => setSheet('tags')} />
        </Group>

        {NOTIFY_SUPPORTED && (
        <Group title={t.settings.groups.notifications}>
          <Row
            title={t.settings.notifications.review}
            sub={notifySub}
            right={<Toggle label={t.settings.notifications.review} value={ns.enabled} onChange={toggleNotifications} />}
            last={!ns.enabled}
          />
          {osOff && Platform.OS !== 'web' && (
            <View style={[styles.row, { borderBottomColor: c.divider }]}>
              <Button title={t.settings.notifications.openSettings} kind="secondary" style={{ flex: 1 }} onPress={() => Linking.openSettings()} />
            </View>
          )}
          {/* 복습 알림을 끄면 연속학습 알림도 오지 않는다. 켜진 것처럼 보이지 않게 딸린 설정을 숨긴다 */}
          {ns.enabled && (
            <>
              <View style={[styles.row, { borderBottomColor: c.divider, flexDirection: 'column', alignItems: 'stretch' }]}>
                <View style={{ gap: 4 }}>
                  <T v="item">{t.settings.notifications.dailyCount}</T>
                  <T v="caption">{t.settings.notifications.dailyCountSub}</T>
                </View>
                <DailyCountSlider value={ns.daily_count} onCommit={(v) => saveNs({ daily_count: v, skipped: false })} />
              </View>
              <Row title={t.settings.notifications.quiet} sub={`${ns.quiet[0]}~${ns.quiet[1]}`} onPress={() => setSheet('quiet')} />
              <Row
                title={t.settings.notifications.streakNudge}
                sub={t.settings.notifications.streakNudgeSub}
                right={
                  <Toggle label={t.settings.notifications.streakNudge} value={ns.streak_nudge} onChange={(v) => saveNs({ streak_nudge: v })} />
                }
                last
              />
            </>
          )}
        </Group>
        )}

        <Group title={t.settings.groups.app}>
          {/* 웹은 진동이 없다 */}
          {Platform.OS !== 'web' && (
            <Row
              title={t.settings.haptics.title}
              sub={t.settings.haptics.sub}
              right={<Toggle label={t.settings.haptics.title} value={haptics.value} onChange={haptics.change} />}
            />
          )}
          <Row title={t.settings.appLang.title} sub={t.settings.appLang.current} onPress={() => setSheet('appLang')} />
          <Row title={t.consent.title} sub={t.consent.viewSub} onPress={() => setSheet('consent')} />
          {PRIVACY_URL && <Row title={t.consent.policy} onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL!)} />}
          <Row title={t.settings.feedback.title} sub={t.settings.feedback.sub} onPress={() => setSheet('feedback')} last />
        </Group>

        <T v="tiny" style={{ textAlign: 'center' }}>
          Pullin’ {Constants.expoConfig?.version ?? ''} ({String(Constants.expoConfig?.extra?.appVariant ?? '')})
        </T>
      </ScrollView>

      <AccountSheet visible={sheet === 'account'} onClose={() => closeIf('account')} title={accountTitle} />
      <ConnectedAppsSheet
        visible={sheet === 'apps'}
        onClose={() => closeIf('apps')}
        apps={apps}
        onDisconnected={(id) => setApps((list) => list.filter((x) => x.id !== id))}
      />
      <TagManager visible={sheet === 'tags'} onClose={() => setSheet(null)} />

      {Platform.OS === 'web' && <ShortcutSheet visible={sheet === 'shortcut'} onClose={() => setSheet(null)} userId={session.user.id} lang={profile.target_lang} />}
      <ConsentSheet visible={sheet === 'consent'} onClose={() => setSheet(null)} error={error} report={report} />
      <FeedbackSheet visible={sheet === 'feedback'} onClose={() => setSheet(null)} />

      <LanguagesSheet visible={sheet === 'langs'} onClose={() => setSheet(null)} error={error} report={report} />
      <LevelSheet visible={sheet === 'level'} onClose={() => setSheet(null)} error={error} report={report} />
      <QuietSheet
        visible={sheet === 'quiet'}
        onClose={() => setSheet(null)}
        quiet={ns.quiet}
        onChange={(side, v) => saveNs(({ quiet }) => ({ quiet: side === 'start' ? [v, quiet[1]] : [quiet[0], v] }))}
        error={error}
      />

      <Sheet visible={sheet === 'appLang'} onClose={() => setSheet(null)} title={t.settings.appLang.title}>
        <ListItem title={t.settings.appLang.korean} sub={t.settings.appLang.koreanSub} divider={false} selected right={<Radio selected />} />
        <T v="caption">{t.settings.appLang.comingSoon}</T>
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
      accessible={!!onPress} // 누를 수 없는 줄이 하나로 묶이면 VoiceOver가 안의 스위치를 못 누른다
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
});
