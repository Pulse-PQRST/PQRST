// F0 온보딩 화면 흐름: 학습 언어, 난이도, 관심사, 저장하는 법, 자동 저장, 알림, 회원가입 순서
//   난이도와 관심사는 언어를 몇 개 골라도 한 페이지씩이다 (docs/onboarding-topics.md)
//   계정 없이 그린다: 고른 값은 화면 상태에만 두고 마지막 회원가입(ID·PW, 확인 메일 없음)에서 계정을 만들고 저장한다
//   '가입 없이 시작하기'(익명 계정)는 기본으로 꺼 둔다 (lib/guest.ts). 켜면 나중에 설정에서 이메일을 연결할 수 있다
//   첫 화면 아래 '로그인'은 ID·PW를 정해 둔 기록으로 들어간다
//   단계마다 본 것을 install_events에 남긴다 (계정 전 로그, lib/install-log.ts). 끝나면 onboarding_completed (lib/onboarding.ts)
//   웹: 알림 단계는 알림 없음 안내. 웹·Android 공유 안내는 SaveGuide가 플랫폼별로
import { type ReactNode, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmailPasswordForm } from '@/components/EmailLink';
import { DailyCountSlider } from '@/components/NotificationSheets';
import { SaveGuide } from '@/components/SaveGuide';
import {
  Button,
  Card,
  Checkbox,
  Chip,
  ErrorText,
  ListItem,
  Logo,
  Page,
  Radio,
  Sheet,
  T,
  Toggle,
  TopBar,
  useColors,
} from '@/components/ui';
import { t } from '@/i18n';
import { useBack } from '@/lib/back';
import { TOPICS, type Topic } from '@/lib/decks';
import { ALLOW_GUEST } from '@/lib/guest';
import { logInstall } from '@/lib/install-log';
import { requestPermission } from '@/lib/notifications';
import { DAILY_MIN } from '@/lib/notify-plan';
import { applyOnboarding, type OnboardingResult } from '@/lib/onboarding';
import { LANGUAGES, LEVEL_UNKNOWN, LEVELS, languageOf, levelLabel } from '@/lib/profile';
import { useSessionState } from '@/lib/session';

const LEVEL_CHOICES = [...LEVELS, LEVEL_UNKNOWN];
const levelOf = (code: string | undefined) => LEVEL_CHOICES.find((l) => l.code === code);
const flagName = (lang: string) => `${languageOf(lang)?.flag ?? ''} ${languageOf(lang)?.label ?? lang}`;

const STEPS = ['lang', 'level', 'topics', 'guide', 'autosave', 'notify', 'account'] as const;
type StepName = (typeof STEPS)[number];
const IS_WEB = Platform.OS === 'web';

export function OnboardingFlow({
  initialLangs = [],
  newAccount = false,
  onSignedUp,
  onFinish,
}: {
  initialLangs?: string[];
  /** 아직 가입하지 않음(계정이 없거나 익명): 첫 화면에 '로그인', 마지막에 회원가입 단계 */
  newAccount?: boolean;
  /** 회원가입과 저장이 끝난 뒤 (이미 계정 화면 안이면 프로필을 다시 읽어야 탭으로 넘어감) */
  onSignedUp?: () => Promise<void>;
  /** 저장 실패면 오류 문구 */
  onFinish: (r: OnboardingResult) => Promise<string | null>;
}) {
  const [step, setStep] = useState(0);
  const [langs, setLangs] = useState<string[]>(initialLangs);
  const [levels, setLevels] = useState<Record<string, string>>({});
  /** 기본 덱을 뺀 언어. 기본은 모두 추가 */
  const [noDeck, setNoDeck] = useState<string[]>([]);
  /** 언어별로 고른 주제. 토글을 껐다 켜거나 뒤로 갔다 와도 남는다 */
  const [topics, setTopics] = useState<Record<string, Topic[]>>({});
  const [autoSave, setAutoSave] = useState(true);
  const [dailyCount, setDailyCount] = useState(DAILY_MIN);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 로그인 시트에 미리 넣을 이메일. null이면 닫힘 */
  const [login, setLogin] = useState<string | null>(null);
  /** 알림 단계에서 고른 것 — 회원가입 단계가 뒤에 있어서 기억해 둔다 */
  const [notify, setNotify] = useState(false);

  // 고른 순서가 아니라 목록 순서 — 첫 언어가 지금 언어 (홈 우상단에서 바꿀 수 있음, 설정에서 순서 바꿈)
  const ordered = LANGUAGES.map((l) => l.code).filter((c) => langs.includes(c));
  const flow: readonly StepName[] = newAccount ? STEPS : STEPS.filter((x) => x !== 'account');
  const cur = flow[Math.min(step, flow.length - 1)];
  useEffect(() => {
    logInstall({ name: 'onboarding_view', step: cur, index: STEPS.indexOf(cur) + 1 });
  }, [cur]);
  const next = () => setStep((s) => Math.min(flow.length - 1, s + 1));
  const back = () => setStep((s) => Math.max(0, s - 1));
  // Android 뒤로 버튼은 이전 단계로 (첫 단계에서만 앱을 나간다). 계정 전이라 내비게이터 밖일 수 있어 useBack
  useBack(() => {
    if (saving) return true;
    if (step === 0) return false;
    back();
    return true;
  });

  const result = (allowed: boolean): OnboardingResult => ({
    langs: ordered,
    levels,
    deckLangs: ordered.filter((x) => !noDeck.includes(x)),
    topics,
    autoSave,
    notify: allowed,
    dailyCount,
  });
  const finish = async (allowed: boolean) => {
    setSaving(true);
    setError(null);
    const err = await onFinish(result(allowed));
    if (err) {
      setSaving(false);
      setError(t.onboarding.startFailed(err));
    }
    // 성공하면 루트가 탭으로 바꾼다
  };
  // 알림을 정한 뒤: 계정이 없으면 회원가입으로, 있으면 바로 끝
  const afterNotify = (allowed: boolean) => {
    if (!newAccount) return finish(allowed);
    setNotify(allowed);
    next();
  };

  const top = step === 0 ? <FirstTop /> : <TopBar title={`${step + 1}/${flow.length}`} onBack={() => !saving && back()} />;
  const toggleTopic = (lang: string, topic: Topic) =>
    setTopics((m) => {
      const x = m[lang] ?? [];
      return { ...m, [lang]: x.includes(topic) ? x.filter((y) => y !== topic) : [...x, topic] };
    });

  const notifyNext = newAccount ? t.common.next : t.onboarding.notify.start;
  const pages: Record<StepName, { body: ReactNode; footer: ReactNode }> = {
    lang: {
      body: (
        <>
          <LanguageStep langs={langs} onChange={setLangs} />
          {newAccount && <TextLink label={t.onboarding.account.loginLink} onPress={() => setLogin('')} />}
        </>
      ),
      footer: <Button title={t.common.next} disabled={!langs.length} onPress={next} />,
    },
    level: {
      body: (
        <>
          <Heading title={t.onboarding.level.title} sub={t.onboarding.level.sub} />
          {ordered.map((lang) => {
            const picked = levelOf(levels[lang]);
            return (
              <View key={lang} style={{ gap: 12 }}>
                <T v="heading">{flagName(lang)}</T>
                <View style={styles.chips} accessibilityRole="radiogroup">
                  {LEVEL_CHOICES.map((l) => (
                    <Chip
                      key={l.code}
                      label={l.label}
                      selected={picked?.code === l.code}
                      onPress={() => setLevels((m) => ({ ...m, [lang]: l.code }))}
                    />
                  ))}
                </View>
                {picked && <T v="sub">{picked.sub}</T>}
              </View>
            );
          })}
        </>
      ),
      footer: <Button title={t.common.next} disabled={ordered.some((lang) => !levels[lang])} onPress={next} />,
    },
    topics: {
      body: (
        <>
          <Heading title={t.onboarding.topics.title} sub={t.onboarding.topics.sub} />
          {ordered.map((lang) => {
            const on = !noDeck.includes(lang);
            const picked = topics[lang] ?? [];
            return (
              <View key={lang} style={{ gap: 12 }}>
                <View style={styles.topicHead}>
                  <T v="heading" style={{ flex: 1 }}>
                    {/* '잘 모르겠어요'는 입문 덱으로 시작한다 */}
                    {t.onboarding.topics.langLevel(flagName(lang), levelLabel(levels[lang] === LEVEL_UNKNOWN.code ? 'A1' : levels[lang]))}
                  </T>
                  <T v="sub">{t.onboarding.topics.deck}</T>
                  <Toggle
                    label={t.onboarding.topics.deckOf(languageOf(lang)?.label ?? '')}
                    value={on}
                    onChange={(v) => setNoDeck((x) => (v ? x.filter((y) => y !== lang) : [...x, lang]))}
                  />
                </View>
                {on && (
                  <>
                    <View style={styles.chips}>
                      {TOPICS.map((topic) => (
                        <Chip
                          key={topic}
                          label={t.tags.names[topic]}
                          selected={picked.includes(topic)}
                          onPress={() => toggleTopic(lang, topic)}
                        />
                      ))}
                    </View>
                    <T v="sub">{picked.length ? t.onboarding.topics.picked : t.onboarding.topics.none}</T>
                  </>
                )}
              </View>
            );
          })}
        </>
      ),
      footer: <Button title={t.common.next} onPress={next} />,
    },
    // 저장하는 법을 자동 저장 고르기보다 먼저 보여 준다
    guide: {
      body: (
        <>
          <Heading title={t.guide.title} />
          <SaveGuide inOrder />
        </>
      ),
      footer: <Button title={t.common.next} onPress={next} />,
    },
    autosave: {
      body: (
        <>
          <Heading title={t.onboarding.autosave.title} />
          <Choice
            selected={autoSave}
            title={t.onboarding.autosave.autoTitle}
            sub={t.onboarding.autosave.autoSub}
            onPress={() => setAutoSave(true)}
          />
          <Choice
            selected={!autoSave}
            title={t.onboarding.autosave.manualTitle}
            sub={t.onboarding.autosave.manualSub}
            onPress={() => setAutoSave(false)}
          />
          <T v="sub">{t.onboarding.autosave.changeLater}</T>
        </>
      ),
      footer: <Button title={t.common.next} onPress={next} />,
    },
    notify: IS_WEB
      ? {
          body: (
            <>
              <Heading title={t.onboarding.notify.webTitle} />
              <T v="sub">{t.onboarding.notify.webSub}</T>
              {error && <ErrorText>{error}</ErrorText>}
            </>
          ),
          footer: <Button title={notifyNext} loading={saving} onPress={() => afterNotify(false)} />,
        }
      : {
          body: (
            <>
              <Heading title={t.onboarding.notify.title} sub={t.onboarding.notify.sub} />
              <View>
                <T v="item">{t.onboarding.notify.dailyCount}</T>
                <DailyCountSlider value={dailyCount} onCommit={setDailyCount} />
              </View>
              <NotificationPreview />
              <T v="caption">{t.onboarding.notify.quietHours}</T>
              {error && <ErrorText>{error}</ErrorText>}
            </>
          ),
          footer: (
            <>
              <Button
                title={t.onboarding.notify.allow}
                loading={saving}
                onPress={async () => afterNotify(await requestPermission().catch(() => false))}
              />
              <Button title={t.onboarding.notify.skip} kind="ghost" disabled={saving} onPress={() => afterNotify(false)} />
            </>
          ),
        },
    account: {
      body: (
        <>
          <Heading title={t.onboarding.account.title} sub={t.onboarding.account.sub} />
          <EmailPasswordForm
            mode="signup"
            afterCreate={async (userId) => {
              const err = await applyOnboarding(userId, result(notify));
              if (!err) await onSignedUp?.();
              return err;
            }}
            onBusy={setSaving}
            onDone={() => {}}
            onLogin={setLogin}
          />
          {error && <ErrorText>{error}</ErrorText>}
        </>
      ),
      footer: ALLOW_GUEST ? (
        <Button title={t.onboarding.account.skip} kind="ghost" disabled={saving} onPress={() => finish(notify)} />
      ) : undefined,
    },
  };
  const page = pages[cur];

  return (
    <>
      {/* key: 단계마다 스크롤을 맨 위에서 시작 */}
      <Page key={cur} top={top} footer={page.footer} contentStyle={{ gap: 24 }}>
        {page.body}
      </Page>
      {newAccount && (
        <Sheet visible={login !== null} onClose={() => setLogin(null)} title={t.onboarding.account.loginTitle}>
          <T v="text">{t.onboarding.account.loginBody}</T>
          {/* 성공하면 세션이 바뀌어 루트가 그 계정의 화면으로 바꾼다 */}
          <EmailPasswordForm mode="login" initialEmail={login ?? ''} onDone={() => setLogin(null)} />
        </Sheet>
      )}
    </>
  );
}

/**
 * 계정 없이 시작하는 처음 실행 (session 'none'). 마지막 단계에서 계정을 만들고(회원가입 또는 익명), 고른 값을 저장한 뒤 세션을 넘긴다.
 * 봇이나 중간에 나간 방문자는 계정이 생기지 않는다. 어디서 나갔는지는 install_events로 본다
 */
export function OnboardingStart() {
  const { start } = useSessionState();
  useEffect(() => {
    logInstall({ name: 'install_opened' });
  }, []);
  return <OnboardingFlow newAccount onFinish={(r) => start((userId) => applyOnboarding(userId, r))} />;
}

/** 학습 언어 선택 본문 — 온보딩 첫 단계 */
export function LanguageStep({ langs, onChange }: { langs: string[]; onChange: (langs: string[]) => void }) {
  const toggle = (code: string) => onChange(langs.includes(code) ? langs.filter((x) => x !== code) : [...langs, code]);
  return (
    <>
      <Heading title={t.onboarding.lang.title} sub={t.onboarding.lang.sub} />
      <View>
        {LANGUAGES.map((l) => (
          <ListItem
            key={l.code}
            title={`${l.flag}  ${l.label}`}
            sub={l.native}
            selected={langs.includes(l.code)}
            onPress={() => toggle(l.code)}
            right={<Checkbox checked={langs.includes(l.code)} />}
          />
        ))}
      </View>
    </>
  );
}

export function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'center' }}>
      <T v="sub" style={{ textDecorationLine: 'underline' }}>
        {label}
      </T>
    </Pressable>
  );
}

export function FirstTop() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 16, paddingHorizontal: 20 }}>
      <Logo />
    </View>
  );
}

export function Heading({ title, sub }: { title: string; sub?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      <T v="display">{title}</T>
      {sub ? (
        <T v="text" style={{ color: c.sub }}>
          {sub}
        </T>
      ) : null}
    </View>
  );
}

function Choice({ selected, title, sub, onPress }: { selected: boolean; title: string; sub: string; onPress: () => void }) {
  return (
    <Card tone={selected ? 'strong' : 'outline'} onPress={onPress} style={{ flexDirection: 'row', gap: 12, padding: 20 }}>
      <Radio selected={selected} />
      <View style={{ flex: 1, gap: 4 }}>
        <T v="heading" style={{ fontSize: 16 }}>
          {title}
        </T>
        <T v="sub">{sub}</T>
      </View>
    </Card>
  );
}

/** 알림 예시 (F8 8-1 모양 그대로) */
function NotificationPreview() {
  const c = useColors();
  return (
    <View style={[styles.preview, { backgroundColor: c.fill }]}>
      <View style={[styles.previewCard, { backgroundColor: c.bg, borderColor: c.line }]}>
        <View style={[styles.appIcon, { backgroundColor: c.inverse }]} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="text" style={{ fontWeight: '700' }}>
            {t.notify.expressionTitle('papel')}
          </T>
          <T v="sub">{t.notify.expressionBody}</T>
        </View>
        <T v="tiny">{t.onboarding.preview.time}</T>
      </View>
      <T v="tiny" style={{ textAlign: 'center' }}>
        {t.onboarding.preview.caption}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  topicHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  preview: { borderRadius: 12, padding: 16, gap: 8 },
  previewCard: { borderWidth: 1, borderRadius: 18, padding: 15, flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  appIcon: { width: 32, height: 32, borderRadius: 8 },
});
