// F9 9-5 설정 — 바로 적용(저장 버튼 없음). 계정 · 학습 · 알림 · 앱
//   학습 설정은 계정(DB)에 저장: 출제량·쉬운 단어 가리기·학습 전 검토 안내 → profiles, 학습 언어·순서·레벨 → user_languages
//   토글: 자동 저장 · 학습 전 검토 안내 · 복습 알림 · Streak 지키기 / 슬라이더: 출제량 5~30 · 하루 알림 2~5 / 세부 메뉴는 바텀시트
//   알림: 하루 알림 횟수(상한), 방해 금지 시간(기본 23:00~08:00), Streak 지키기 알림. 보내는 시각은 앱이 계산한다
//   계정: 익명 계정에 이메일을 연결하면 같은 기록이 이메일 계정으로 백업된다. 시트에 로그아웃(이메일 계정만), 맨 아래에 계정 삭제(확인 창 한 번)
//   연결된 앱: Claude에서 허용한 것. 하나도 없으면 줄이 안 보인다
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as WebBrowser from 'expo-web-browser';
import { useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { DragList } from '@/components/DragList';
import { EmailPasswordForm } from '@/components/EmailLink';
import { FeedbackSheet } from '@/components/FeedbackSheet';
import { DailyCountSlider, QuietSheet } from '@/components/NotificationSheets';
import { QuizSizeSlider } from '@/components/StepSlider';
import { TagManager } from '@/components/Tags';
import { Button, Checkbox, Chip, ErrorText, Icon, ListItem, Radio, Sheet, T, Toggle, TopBar, useColors, useToast } from '@/components/ui';
import { t } from '@/i18n';
import { deleteAccount, logout } from '@/lib/account';
import { ask, tell } from '@/lib/ask';
import { type ConnectedApp, disconnectApp, fetchConnectedApps } from '@/lib/connected-apps';
import { isNetworkError } from '@/lib/connection';
import { logEvent, logSettingChanged } from '@/lib/events';
import { PRIVACY_URL } from '@/lib/legal';
import { shortDate } from '@/lib/library';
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

type SheetKind = 'account' | 'apps' | 'langs' | 'level' | 'quiet' | 'appLang' | 'feedback' | 'tags' | null;

/** 기기 알림이 꺼져 있을 때 — 플랫폼마다 설정 앱 이름 */
const OS_OFF = Platform.OS === 'android' ? t.settings.notifications.osOffAndroid : t.settings.notifications.osOffIos;

/** '영어 중급' · 자동이면 '영어 자동(입문)' */
function levelText(l: UserLanguage): string {
  const name = languageOf(l.lang)?.label ?? l.lang;
  return l.level_auto ? t.settings.learning.langLevelAuto(name, levelLabel(l.level)) : t.settings.learning.langLevel(name, levelLabel(l.level));
}

export default function Settings() {
  const c = useColors();
  const session = useSession();
  const { profile, languages, update, saveLanguages, setLevel } = useProfile();
  const { prefs, setPrefs } = usePrefs();
  const [sheet, showSheet] = useState<SheetKind>(null);
  /** 저장하지 못한 이유. 시트가 열려 있으면 그 안에, 아니면 토스트로 */
  const [error, setError] = useState<string | null>(null);
  const inSheet = useRef(false);
  useEffect(() => {
    inSheet.current = sheet !== null;
  }, [sheet]);
  const toast = useToast();
  const setSheet = (next: SheetKind) => {
    setError(null);
    showSheet(next);
  };
  /** 오류를 보이고, 저장됐는지 돌려준다 */
  const report = (err: string | null) => {
    if (err && !inSheet.current) toast.show(err, 'error');
    else setError(err);
    return !err;
  };
  const sheetError = error && <ErrorText>{error}</ErrorText>;
  const [removing, setRemoving] = useState(false);
  const [linking, setLinking] = useState(false);
  const [removeError, setRemoveError] = useState(false);
  const [apps, setApps] = useState<ConnectedApp[]>([]);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [appsError, setAppsError] = useState<string | null>(null);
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
  // 연결된 앱 — 못 불러오면 전 목록을 그대로 둔다. 익명 계정은 연결할 수 없다
  const hasEmail = !session.user.is_anonymous;
  useFocusEffect(
    useCallback(() => {
      if (hasEmail) fetchConnectedApps().then(setApps).catch((e) => console.warn('connected apps', String(e)));
    }, [hasEmail]),
  );

  const save = async (patch: Parameters<typeof update>[0]) => report(await update(patch));
  const saveToggle = async (key: 'auto_save' | 'review_reminder', v: boolean) => {
    if (await save({ [key]: v })) logSettingChanged(key, profile[key], v);
  };
  const saveNs = async (p: Partial<NotificationSettings>) => {
    const ok = await save({ notification_settings: { ...ns, ...p } });
    if (ok) for (const [k, v] of Object.entries(p)) logSettingChanged(`notification.${k}`, ns[k as keyof NotificationSettings], v);
    return ok;
  };

  const toggleNotifications = async (on: boolean) => {
    if (on) {
      const perm = await Notifications.getPermissionsAsync();
      const granted = perm.granted || (perm.canAskAgain && (await requestPermission()));
      if (!granted) {
        const n = t.settings.notifications;
        if (await ask(n.permissionTitle, n.permissionBody, n.openSettings, { cancel: t.common.close })) Linking.openSettings();
        return;
      }
    }
    saveNs({ enabled: on });
  };

  const setLangs = async (next: string[]) => {
    if (!next.length) return false; // 1개 이상
    const ok = report(await saveLanguages(next.map((lang) => ({ lang }))));
    if (ok) logSettingChanged('learning_langs', langs, next);
    return ok;
  };

  /** 빼면 그 언어의 난이도 설정이 지워진다 → 확인 */
  const removeLang = async (code: string) => {
    const s = t.settings.learning;
    const ok = await ask(s.removeLangTitle(languageOf(code)?.label ?? code), s.removeLangBody, s.removeLang, { destructive: true });
    if (ok) setLangs(langs.filter((x) => x !== code));
  };

  const pickLevel = async (lang: string, code: string) => {
    const unknown = code === LEVEL_UNKNOWN.code;
    const before = languages.find((l) => l.lang === lang);
    const level = unknown ? (before?.level ?? 'A1') : code;
    const err = await setLevel(lang, level, unknown);
    report(err);
    if (!err && before && (before.level !== level || before.level_auto !== unknown)) {
      logEvent('level_changed', { lang, from: before.level, to: level, reason: 'manual', auto: unknown });
    }
  };

  const accountTitle = session.user.is_anonymous ? t.settings.account.emailLink : t.settings.account.profile;
  const openAccount = () => {
    setRemoveError(false);
    setSheet('account');
  };

  const signOut = async () => {
    if (await ask(t.settings.account.logoutTitle, t.settings.account.logoutBody, t.settings.account.logout)) await logout();
  };

  const disconnect = async (app: ConnectedApp) => {
    const s = t.settings.apps;
    if (disconnecting || !(await ask(s.disconnectTitle(app.name), s.disconnectBody, s.disconnect, { destructive: true }))) return;
    setDisconnecting(app.id);
    setAppsError(null);
    try {
      await disconnectApp(app.id);
      setApps((list) => list.filter((x) => x.id !== app.id));
      // 기다리는 사이 다른 시트를 열었으면 그대로 둔다
      if (apps.length === 1) showSheet((s) => (s === 'apps' ? null : s));
    } catch (e) {
      setAppsError(isNetworkError(e) ? t.errors.network : s.disconnectFailed);
    } finally {
      setDisconnecting(null);
    }
  };

  const removeAccount = async () => {
    if (removing) return;
    const ok = await ask(t.settings.account.removeTitle, t.settings.account.removeBody, t.common.delete, { destructive: true });
    if (!ok) return;
    setRemoving(true);
    setRemoveError(false);
    // 성공하면 세션이 사라져 루트가 첫 화면(온보딩)으로 바꾼다
    if (await deleteAccount()) return;
    setRemoving(false);
    setRemoveError(true);
  };

  // '복습 알림' 아래 — 지금 상태: 꺼짐 / 기기 알림 꺼짐 / 하루 최대 N번
  const osOff = ns.enabled && osNotify === false;
  const notifySub = !ns.enabled ? t.settings.notifications.off : osOff ? OS_OFF : t.settings.notifications.dailyMax(ns.daily_count);
  const curLevel = selectedLangs.find((l) => l.lang === levelLang) ?? selectedLangs[0];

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
            onPress={openAccount}
            last={!apps.length}
          />
          {apps.length > 0 && (
            <Row
              title={t.settings.apps.title}
              sub={apps.map((a) => a.name).join(' · ')}
              onPress={() => {
                setAppsError(null);
                setSheet('apps');
              }}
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
                onChange={(v) => saveToggle('auto_save', v)}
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
                onChange={(v) => saveToggle('review_reminder', v)}
              />
            }
          />
          <View style={[styles.row, { borderBottomColor: c.divider, flexDirection: 'column', alignItems: 'stretch' }]}>
            <T v="item">{t.common.quizSize}</T>
            <T v="caption">{t.settings.learning.quizSizeSub}</T>
            <QuizSizeSlider value={prefs.quizSize} onCommit={(v) => setPrefs({ quizSize: v }).then(report)} />
          </View>
          <Row
            title={t.settings.learning.langs}
            sub={langs.map((x) => languageOf(x)?.label ?? x).join(' · ')}
            onPress={() => setSheet('langs')}
          />
          <Row
            title={t.settings.learning.level}
            sub={selectedLangs.map(levelText).join(' · ')}
            onPress={() => {
              setLevelLang(profile.target_lang ?? langs[0]);
              setSheet('level');
            }}
          />
          <Row title={t.tags.manage} sub={t.tags.manageSub} onPress={() => setSheet('tags')} />
        </Group>

        {/* 웹은 로컬 알림 없음 */}
        {Platform.OS !== 'web' && (
        <Group title={t.settings.groups.notifications}>
          <Row
            title={t.settings.notifications.review}
            sub={notifySub}
            right={<Toggle label={t.settings.notifications.review} value={ns.enabled} onChange={toggleNotifications} />}
          />
          {osOff && (
            <View style={[styles.row, { borderBottomColor: c.divider }]}>
              <Button title={t.settings.notifications.openSettings} kind="secondary" style={{ flex: 1 }} onPress={() => Linking.openSettings()} />
            </View>
          )}
          <View style={[styles.row, { borderBottomColor: c.divider, flexDirection: 'column', alignItems: 'stretch' }]}>
            <T v="item">{t.settings.notifications.dailyCount}</T>
            <T v="caption">{t.settings.notifications.dailyCountSub}</T>
            <DailyCountSlider value={ns.daily_count} onCommit={(v) => saveNs({ daily_count: v, skipped: false })} />
          </View>
          <Row title={t.settings.notifications.quiet} sub={`${ns.quiet[0]}–${ns.quiet[1]}`} onPress={() => setSheet('quiet')} />
          <Row
            title={t.settings.notifications.streakNudge}
            sub={t.settings.notifications.streakNudgeSub}
            right={
              <Toggle label={t.settings.notifications.streakNudge} value={ns.streak_nudge} onChange={(v) => saveNs({ streak_nudge: v })} />
            }
            last
          />
        </Group>
        )}

        <Group title={t.settings.groups.app}>
          <Row title={t.settings.appLang.title} sub={t.settings.appLang.current} onPress={() => setSheet('appLang')} />
          {PRIVACY_URL && <Row title={t.consent.policy} onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL!)} />}
          <Row title={t.settings.feedback.title} sub={t.settings.feedback.sub} onPress={() => setSheet('feedback')} last />
        </Group>

        <T v="tiny" style={{ textAlign: 'center' }}>
          PQRST {Constants.expoConfig?.version ?? ''} ({String(Constants.expoConfig?.extra?.appVariant ?? '')})
        </T>
      </ScrollView>

      <Sheet visible={sheet === 'account'} onClose={() => !removing && setSheet(null)} title={accountTitle}>
        {session.user.is_anonymous ? (
          <>
            <T v="text">{t.settings.account.anonymousInfo}</T>
            <EmailPasswordForm
              mode="link"
              onBusy={setLinking}
              onDone={(email) => {
                logEvent('setting_changed', { key: 'email_linked', from: null, to: 'linked' });
                showSheet((s) => (s === 'account' ? null : s));
                setError(null);
                tell(t.settings.account.linkedTitle, t.settings.account.linkedBody(email), t.common.confirm);
              }}
            />
          </>
        ) : (
          <>
            <T v="text">{t.settings.account.backedUp(session.user.email ?? '')}</T>
            <T v="caption">{t.settings.account.restoreHint}</T>
            <Button title={t.settings.account.logout} kind="secondary" disabled={removing} onPress={signOut} />
            <Button title={t.common.close} kind="ghost" disabled={removing} onPress={() => setSheet(null)} />
          </>
        )}
        <T v="caption">{t.settings.account.userId(session.user.id.slice(0, 8))}</T>
        {removeError && <ErrorText>{t.settings.account.removeFailed}</ErrorText>}
        <Button title={t.settings.account.remove} kind="danger" loading={removing} disabled={linking} onPress={removeAccount} />
      </Sheet>

      <Sheet visible={sheet === 'apps'} onClose={() => setSheet(null)} title={t.settings.apps.title}>
        <T v="text">{t.settings.apps.info}</T>
        <View>
          {apps.map((a, i) => (
            <ListItem
              key={a.id}
              title={a.name}
              sub={[t.settings.apps.connectedAt(shortDate(a.connectedAt)), a.from && t.settings.apps.unverified(a.from)].filter(Boolean).join('\n')}
              divider={i < apps.length - 1}
              right={
                <Button title={t.settings.apps.disconnect} kind="ghost" loading={disconnecting === a.id} onPress={() => disconnect(a)} />
              }
            />
          ))}
        </View>
        {appsError && <ErrorText>{appsError}</ErrorText>}
      </Sheet>

      <TagManager visible={sheet === 'tags'} onClose={() => setSheet(null)} />

      <FeedbackSheet visible={sheet === 'feedback'} onClose={() => setSheet(null)} />

      {/* 학습 언어: 온보딩 0-1과 같은 체크 목록. 고른 언어는 위에 순서대로, 오른쪽 ≡를 끌어 순서 바꿈 */}
      <Sheet visible={sheet === 'langs'} onClose={() => setSheet(null)} title={t.settings.learning.langs}>
        <View>
          <DragList
            items={langs}
            keyOf={(code) => code}
            accessibilityLabelOf={(code) => languageOf(code)?.label ?? code}
            onMove={setLangs}
            renderItem={(code, i) => {
              const l = languageOf(code);
              const last = langs.length === 1; // 1개 이상 — 마지막 하나는 못 뺌
              return (
                <ListItem
                  title={l ? `${l.flag}  ${l.label}` : code}
                  sub={l?.native}
                  selected
                  divider={i < langs.length - 1 || unpicked.length > 0}
                  onPress={last ? undefined : () => removeLang(code)}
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
        <T v="caption">{t.settings.learning.langsHint}</T>
        {sheetError}
      </Sheet>

      {/* 레벨: 위에 언어 칩, 아래 레벨 목록 + 자동으로 맞추기 */}
      <Sheet visible={sheet === 'level'} onClose={() => setSheet(null)} title={t.settings.learning.level}>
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
              title={t.settings.learning.levelAuto}
              sub={t.settings.learning.levelAutoSub}
              right={
                <Toggle
                  label={t.settings.learning.levelAuto}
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
                    sub={curLevel.level_auto && l.code === curLevel.level ? t.settings.learning.levelCurrentAuto(l.sub) : l.sub}
                    selected={selected}
                    divider={i < LEVELS.length - 1}
                    right={<Radio selected={selected} />}
                    onPress={() => pickLevel(curLevel.lang, l.code)}
                  />
                );
              })}
            </View>
            <T v="caption">{t.settings.learning.levelManualHint}</T>
          </>
        )}
        {sheetError}
      </Sheet>

      <QuietSheet visible={sheet === 'quiet'} onClose={() => setSheet(null)} quiet={ns.quiet} onChange={(q) => saveNs({ quiet: q })} error={error} />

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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
