// F0 온보딩 화면 흐름: 학습 언어, 언어별 레벨, 저장하는 법, 자동 저장, 알림 순서
//   계정 없이 그린다: 고른 값은 화면 상태에만 두고 마지막 '시작하기'/'건너뛰기'에서 onFinish (익명 계정은 그때 만듦)
//   onboarding_step 지표는 없앰 (계정 전이라 남길 곳이 없음). 끝나면 onboarding_completed 하나 (lib/onboarding.ts)
//   첫 화면 아래 '회원가입'(ID·PW로 새 계정, 확인 메일 없음)·'로그인'(ID·PW를 정해 둔 기록으로). 둘 다 안 하고 시작해도 된다
//   웹: 알림 단계는 알림 없음 안내. 웹·Android 공유 안내는 SaveGuide가 플랫폼별로
import { type ReactNode, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmailPasswordForm } from '@/components/EmailLink';
import { DailyCountSlider } from '@/components/NotificationSheets';
import { SaveGuide } from '@/components/SaveGuide';
import {
  Button,
  Card,
  Checkbox,
  ErrorText,
  ListItem,
  Logo,
  Page,
  Radio,
  Sheet,
  T,
  TopBar,
  useColors,
} from '@/components/ui';
import { t } from '@/i18n';
import { useBack } from '@/lib/back';
import { requestPermission } from '@/lib/notifications';
import { DAILY_MIN } from '@/lib/notify-plan';
import { applyOnboarding, type OnboardingResult } from '@/lib/onboarding';
import { LANGUAGES, LEVEL_UNKNOWN, LEVELS, languageOf } from '@/lib/profile';
import { useSessionState } from '@/lib/session';

type StepName = 'lang' | 'level' | 'guide' | 'autosave' | 'notify';
const STEP_NO: Record<StepName, number> = { lang: 1, level: 2, guide: 3, autosave: 4, notify: 5 };
const IS_WEB = Platform.OS === 'web';

export function OnboardingFlow({
  initialLangs = [],
  allowRestore = false,
  onFinish,
}: {
  initialLangs?: string[];
  /** 첫 화면에 '회원가입'·'로그인' (계정이 없을 때만) */
  allowRestore?: boolean;
  /** 저장 실패면 오류 문구 */
  onFinish: (r: OnboardingResult) => Promise<string | null>;
}) {
  const [step, setStep] = useState(0);
  const [langs, setLangs] = useState<string[]>(initialLangs);
  const [levels, setLevels] = useState<Record<string, string>>({});
  const [autoSave, setAutoSave] = useState(true);
  const [dailyCount, setDailyCount] = useState(DAILY_MIN);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [account, setAccount] = useState<'signup' | 'login' | null>(null);

  // 고른 순서가 아니라 목록 순서 — 첫 언어가 지금 언어 (홈 우상단에서 바꿀 수 있음, 설정에서 순서 바꿈)
  const ordered = LANGUAGES.map((l) => l.code).filter((c) => langs.includes(c));
  const flow: { name: StepName; lang?: string }[] = [
    { name: 'lang' },
    ...ordered.map((lang) => ({ name: 'level' as const, lang })),
    { name: 'guide' },
    { name: 'autosave' },
    { name: 'notify' },
  ];
  const cur = flow[Math.min(step, flow.length - 1)];
  const next = () => setStep((s) => Math.min(flow.length - 1, s + 1));
  const back = () => setStep((s) => Math.max(0, s - 1));
  // Android 뒤로 버튼은 이전 단계로 (첫 단계에서만 앱을 나간다). 계정 전이라 내비게이터 밖일 수 있어 useBack
  useBack(() => {
    if (step === 0) return false;
    back();
    return true;
  });

  const finish = async (notify: boolean) => {
    setSaving(true);
    setError(null);
    const err = await onFinish({ langs: ordered, levels, autoSave, notify, dailyCount });
    if (err) {
      setSaving(false);
      setError(t.onboarding.startFailed(err));
    }
    // 성공하면 루트가 탭으로 바꾼다
  };

  const top = step === 0 ? <FirstTop /> : <TopBar title={`${STEP_NO[cur.name]}/5`} onBack={back} />;
  const curLang = cur.lang ? languageOf(cur.lang) : null;
  const curLevel = cur.lang ? (levels[cur.lang] ?? null) : null;

  const pages: Record<StepName, { body: ReactNode; footer: ReactNode }> = {
    lang: {
      body: (
        <>
          <LanguageStep langs={langs} onChange={setLangs} />
          {allowRestore && (
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 24 }}>
              <TextLink label={t.onboarding.account.signUp} onPress={() => setAccount('signup')} />
              <TextLink label={t.onboarding.account.login} onPress={() => setAccount('login')} />
            </View>
          )}
        </>
      ),
      footer: <Button title={t.common.next} disabled={!langs.length} onPress={next} />,
    },
    level: {
      body: (
        <>
          <Heading title={t.onboarding.level.title(curLang?.label ?? '')} sub={t.onboarding.level.sub} />
          <View>
            {[...LEVELS, LEVEL_UNKNOWN].map((l) => (
              <ListItem
                key={l.code}
                title={l.label}
                sub={l.sub}
                selected={curLevel === l.code}
                onPress={() => cur.lang && setLevels((m) => ({ ...m, [cur.lang!]: l.code }))}
                right={<Radio selected={curLevel === l.code} />}
              />
            ))}
          </View>
        </>
      ),
      footer: <Button title={t.common.next} disabled={!curLevel} onPress={next} />,
    },
    // 저장하는 법을 자동 저장 고르기보다 먼저 보여 준다
    guide: {
      body: (
        <>
          <Heading title={t.guide.title} />
          <SaveGuide />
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
          footer: <Button title={t.onboarding.notify.start} loading={saving} onPress={() => finish(false)} />,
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
                title={t.onboarding.notify.start}
                loading={saving}
                onPress={async () => {
                  const granted = await requestPermission().catch(() => false);
                  finish(granted);
                }}
              />
              <Button title={t.onboarding.notify.startWithout} kind="ghost" disabled={saving} onPress={() => finish(false)} />
            </>
          ),
        },
  };
  const page = pages[cur.name];

  return (
    <>
      <Page top={top} footer={page.footer} contentStyle={{ gap: 24 }}>
        {page.body}
      </Page>
      {allowRestore && (
        <Sheet
          visible={account !== null}
          onClose={() => setAccount(null)}
          title={account === 'signup' ? t.onboarding.account.signUpTitle : t.onboarding.account.loginTitle}
        >
          <T v="text">{account === 'signup' ? t.onboarding.account.signUpBody : t.onboarding.account.loginBody}</T>
          {/* 성공하면 세션이 바뀌어 루트가 그 계정의 화면으로 바꾼다 (가입은 온보딩 언어 선택부터). key: 시트를 바꾸면 입력을 비움 */}
          {account && <EmailPasswordForm key={account} mode={account} onDone={() => setAccount(null)} />}
        </Sheet>
      )}
    </>
  );
}

/**
 * 계정 없이 시작하는 처음 실행 (session 'none'). 마지막 '시작하기'에서 익명 계정을 만들고, 고른 값을 저장한 뒤 세션을 넘긴다.
 * 봇이나 중간에 나간 방문자는 계정이 생기지 않는다
 */
export function OnboardingStart() {
  const { start } = useSessionState();
  return <OnboardingFlow allowRestore onFinish={(r) => start((userId) => applyOnboarding(userId, r))} />;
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

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8}>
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
  preview: { borderRadius: 12, padding: 16, gap: 8 },
  previewCard: { borderWidth: 1, borderRadius: 18, padding: 15, flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  appIcon: { width: 32, height: 32, borderRadius: 8 },
});
