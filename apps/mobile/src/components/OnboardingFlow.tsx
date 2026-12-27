// F0 온보딩 화면 흐름: 학습 언어, 난이도, 관심사, 저장하는 법, 자동 저장, 알림, 개인정보 동의, 회원가입 순서
//   동의는 이메일을 받기 전에 묻는다. 로그인으로 들어온 사람은 app/consent.tsx가 묻는다
//   난이도와 관심사는 언어를 몇 개 골라도 한 페이지씩이다 (docs/onboarding-topics.md)
//   계정 없이 그린다: 고른 값은 화면 상태에만 두고 마지막 회원가입(ID·PW, 확인 메일 없음)에서 계정을 만들고 저장한다
//   '가입 없이 시작하기'(익명 계정)는 기본으로 꺼 둔다 (lib/guest.ts). 켜면 나중에 설정에서 이메일을 연결할 수 있다
//   첫 화면 아래 '로그인'은 ID·PW를 정해 둔 기록으로 들어간다
//   단계마다 본 것을 install_events에 남긴다 (계정 전 로그, lib/install-log.ts). 끝나면 onboarding_completed (lib/onboarding.ts)
//   웹: 알림 단계는 알림 없음 안내. 웹·Android 공유 안내는 SaveGuide가 플랫폼별로
import { type ReactNode, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { EmailPasswordForm } from '@/components/EmailPasswordForm';
import { ConsentItems } from '@/components/ConsentItems';
import { FirstTop, Heading, TextLink } from '@/components/FirstScreen';
import { type Answers, firstAnswers, orderedLangs, toResult } from '@/components/onboarding/answers';
import { AutoSaveStep, LanguageStep, LevelStep, NotifyStep, TopicsStep } from '@/components/onboarding/steps';
import { SaveGuide } from '@/components/SaveGuide';
import { Button, ErrorText, Page, Sheet, T, TopBar } from '@/components/ui';
import { t } from '@/i18n';
import { useBack } from '@/lib/back';
import { CONSENTS } from '@/lib/consent';
import { ALLOW_GUEST } from '@/lib/guest';
import { logInstall } from '@/lib/install-log';
import { requestPermission } from '@/lib/notifications';
import { applyOnboarding, type OnboardingResult } from '@/lib/onboarding';
import { useSessionState } from '@/lib/session';
import { useSettled } from '@/lib/use-settled';

const STEPS = ['lang', 'level', 'topics', 'guide', 'autosave', 'notify', 'consent', 'account'] as const;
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
  const [answers, setAnswers] = useState(() => firstAnswers(initialLangs));
  const set = (patch: Partial<Answers>) => setAnswers((a) => ({ ...a, ...patch }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 로그인 시트에 미리 넣을 이메일. null이면 닫힘 */
  const [login, setLogin] = useState<string | null>(null);
  /** 알림 단계에서 고른 것 — 회원가입 단계가 뒤에 있어서 기억해 둔다 */
  const [notify, setNotify] = useState(false);
  /** 회원가입 단계에서 적던 이메일. 앞 단계에 다녀와도 남긴다 (PW는 다시 적는다) */
  const [email, setEmail] = useState('');

  const langs = orderedLangs(answers);
  const flow: readonly StepName[] = newAccount ? STEPS : STEPS.filter((x) => x !== 'consent' && x !== 'account');
  const cur = flow[Math.min(step, flow.length - 1)];
  useEffect(() => {
    logInstall({ name: 'onboarding_view', step: cur, index: STEPS.indexOf(cur) + 1 });
  }, [cur]);
  // 단계가 바뀐 직후의 누름은 무시한다. '다음'을 두 번 누르면 같은 자리의 '알림 안 받기'가 눌린다
  const settled = useSettled(cur);
  const next = () => setStep((s) => Math.min(flow.length - 1, s + 1));
  const back = () => setStep((s) => Math.max(0, s - 1));
  // Android 뒤로 버튼은 이전 단계로 (첫 단계에서만 앱을 나간다). 계정 전이라 내비게이터 밖일 수 있어 useBack
  useBack(() => {
    if (saving) return true;
    if (step === 0) return false;
    back();
    return true;
  });

  const finish = async (allowed: boolean) => {
    setSaving(true);
    setError(null);
    const err = await onFinish(toResult(answers, allowed));
    if (err) {
      setSaving(false);
      setError(t.onboarding.startFailed(err));
    }
    // 성공하면 루트가 탭으로 바꾼다
  };
  // 알림을 정한 뒤: 계정이 없으면 동의와 회원가입으로, 있으면 바로 끝
  const afterNotify = (allowed: boolean) => {
    if (!newAccount) return finish(allowed);
    setNotify(allowed);
    next();
  };

  const top = step === 0 ? <FirstTop /> : <TopBar title={`${step + 1}/${flow.length}`} onBack={() => !saving && back()} />;
  const nextButton = (disabled = false) => <Button title={t.common.next} disabled={disabled} onPress={() => settled() && next()} />;
  const errorLine = error && <ErrorText>{error}</ErrorText>;

  const page = (): { body: ReactNode; footer: ReactNode } => {
    switch (cur) {
      case 'lang':
        return {
          body: (
            <>
              <LanguageStep langs={answers.langs} onChange={(x) => set({ langs: x })} />
              {newAccount && <TextLink label={t.onboarding.account.loginLink} onPress={() => setLogin('')} />}
            </>
          ),
          footer: nextButton(!langs.length),
        };
      case 'level':
        return {
          body: (
            <LevelStep
              langs={langs}
              levels={answers.levels}
              onPick={(lang, level) => setAnswers((a) => ({ ...a, levels: { ...a.levels, [lang]: level } }))}
            />
          ),
          footer: nextButton(langs.some((lang) => !answers.levels[lang])),
        };
      case 'topics':
        return { body: <TopicsStep langs={langs} answers={answers} onChange={setAnswers} />, footer: nextButton() };
      // 저장하는 법을 자동 저장 고르기보다 먼저 보여 준다
      case 'guide':
        return {
          body: (
            <>
              <Heading title={t.guide.title} />
              <SaveGuide inOrder />
            </>
          ),
          footer: nextButton(),
        };
      case 'autosave':
        return { body: <AutoSaveStep on={answers.autoSave} onChange={(autoSave) => set({ autoSave })} />, footer: nextButton() };
      case 'notify':
        return IS_WEB
          ? {
              body: (
                <>
                  <Heading title={t.onboarding.notify.webTitle} />
                  <T v="sub">{t.onboarding.notify.webSub}</T>
                  {errorLine}
                </>
              ),
              footer: (
                <Button
                  title={newAccount ? t.common.next : t.onboarding.notify.start}
                  loading={saving}
                  onPress={() => afterNotify(false)}
                />
              ),
            }
          : {
              body: (
                <>
                  <NotifyStep lang={langs[0]} dailyCount={answers.dailyCount} onDailyCount={(dailyCount) => set({ dailyCount })} />
                  {errorLine}
                </>
              ),
              footer: (
                <>
                  <Button
                    title={t.onboarding.notify.allow}
                    loading={saving}
                    onPress={async () => settled() && afterNotify(await requestPermission().catch(() => false))}
                  />
                  <Button title={t.onboarding.notify.skip} kind="ghost" disabled={saving} onPress={() => settled() && afterNotify(false)} />
                </>
              ),
            };
      case 'consent':
        return {
          body: <ConsentItems items={CONSENTS} checked={answers.consents} onChange={(consents) => set({ consents })} />,
          footer: (
            <Button
              title={t.consent.next}
              disabled={answers.consents.length < CONSENTS.length}
              onPress={() => {
                if (!settled()) return;
                set({ consentedAt: new Date().toISOString() });
                next();
              }}
            />
          ),
        };
      case 'account':
        return {
          body: (
            <>
              <Heading title={t.onboarding.account.title} sub={t.onboarding.account.sub} />
              <EmailPasswordForm
                mode="signup"
                initialEmail={email}
                onEmail={setEmail}
                afterCreate={async (userId) => {
                  const err = await applyOnboarding(userId, toResult(answers, notify));
                  if (!err) await onSignedUp?.();
                  return err;
                }}
                onBusy={setSaving}
                onDone={() => {}}
                onLogin={setLogin}
              />
              {errorLine}
            </>
          ),
          footer: ALLOW_GUEST ? (
            <Button title={t.onboarding.account.skip} kind="ghost" disabled={saving} onPress={() => finish(notify)} />
          ) : undefined,
        };
    }
  };
  const { body, footer } = page();

  return (
    <>
      {/* key: 단계마다 스크롤을 맨 위에서 시작 */}
      <Page key={cur} top={top} footer={footer} contentStyle={{ gap: 24 }}>
        {body}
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
