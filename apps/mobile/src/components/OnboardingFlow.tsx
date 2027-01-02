// F0 온보딩 화면 흐름: 학습 언어, 난이도, 관심사, 저장하는 법, 자동 저장, 하루 문제 개수, 알림 순서. 끝에 튜토리얼(가짜 화면)
//   회원가입과 개인정보 동의는 이보다 먼저 한다 (components/StartFlow)
//   난이도와 관심사는 언어를 몇 개 골라도 한 페이지씩이다 (docs/onboarding-topics.md)
//   고른 값은 화면 상태에만 두고 마지막 알림 단계에서 한 번에 저장한다. 그 뒤로는 앞 단계로 돌아가지 않는다
//   단계마다 본 것을 install_events에 남긴다 (lib/install-log.ts). 끝나면 onboarding_completed (lib/onboarding.ts)
//   임시 웹앱의 iPhone: 튜토리얼 다음에 단축어 연결. 저장해 보기는 학습 언어가 서버에 있어야 돼서 저장한 뒤에 둔다
//   웹: 알림 단계는 알림 없음 안내. 웹·Android 공유 안내는 SaveGuide가 플랫폼별로
import { type ReactNode, useEffect, useState } from 'react';

import { Heading } from '@/components/FirstScreen';
import { type Answers, firstAnswers, orderedLangs, toResult } from '@/components/onboarding/answers';
import { ReportStep } from '@/components/onboarding/ReportStep';
import { AutoSaveStep, GoalStep, LanguageStep, LevelStep, NotifyStep, TopicsStep } from '@/components/onboarding/steps';
import { ShortcutStep } from '@/components/onboarding/ShortcutStep';
import { SCENES, Tutorial } from '@/components/onboarding/Tutorial';
import { SaveGuide } from '@/components/SaveGuide';
import { Button, ErrorText, Page, T, TopBar } from '@/components/ui';
import { t } from '@/i18n';
import { useBack } from '@/lib/back';
import { logInstall } from '@/lib/install-log';
import { NOTIFY_SUPPORTED, requestPermission } from '@/lib/notifications';
import type { OnboardingResult } from '@/lib/onboarding';
import { REPORT_ON } from '@/lib/report-context';
import { SHORTCUT_ON } from '@/lib/shortcut';
import { useSettled } from '@/lib/use-settled';

const STEPS = ['lang', 'level', 'topics', 'guide', 'autosave', 'goal', 'notify'] as const;

export function OnboardingFlow({
  initialLangs = [],
  onSave,
  onFinish,
  replay = false,
  tutorialOnly = false,
}: {
  initialLangs?: string[];
  /** 알림 단계를 마치면 저장한다. 튜토리얼 도중에 앱을 꺼도 온보딩을 다시 하지 않게. 실패면 오류 문구 */
  onSave: (r: OnboardingResult) => Promise<string | null>;
  /** 튜토리얼까지 끝나 홈으로 넘어갈 때. 실패면 오류 문구 */
  onFinish: () => Promise<string | null>;
  /** 다시 보기 (개발용, app/onboarding-replay). 본 단계를 기록하지 않고 알림 권한도 묻지 않는다 */
  replay?: boolean;
  /** 다시 보기에서 튜토리얼부터 */
  tutorialOnly?: boolean;
}) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState(() => firstAnswers(initialLangs));
  const set = (patch: Partial<Answers>) => setAnswers((a) => ({ ...a, ...patch }));
  /** 저장하는 동안 누른 버튼 */
  const [saving, setSaving] = useState<'allow' | 'skip' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const langs = orderedLangs(answers);
  const cur = STEPS[Math.min(step, STEPS.length - 1)];
  useEffect(() => {
    if (replay) return;
    // 1번은 회원가입 (SignupPage)
    logInstall({ name: 'onboarding_view', step: cur, index: STEPS.indexOf(cur) + 2 });
  }, [cur, replay]);
  /** 알림 단계까지 저장했다. 이제 튜토리얼이 나오고, 신고 손잡이 안내(REPORT_ON일 때만)로 끝난다 */
  const [saved, setSaved] = useState(tutorialOnly);
  /** 튜토리얼 다음의 화면들. 다시 보기에서는 키를 만들지 않게 연결을 뺀다 */
  const extras = [...(SHORTCUT_ON && !replay ? (['shortcut'] as const) : []), ...(REPORT_ON ? (['report'] as const) : [])];
  /** 튜토리얼 장면. 끝까지 봤으면 SCENES.length부터 extras의 차례 */
  const [scene, setScene] = useState(0);
  /** 튜토리얼에서 고른 표현. 신고 안내에서 뒤로 와도 남아 있게 여기 둔다. 고르기 전에는 null */
  const [picks, setPicks] = useState<string[] | null>(null);
  // 단계가 바뀐 직후의 누름은 무시한다. '다음'을 두 번 누르면 같은 자리의 '알림 안 받기'가 눌린다
  const settled = useSettled(saved ? scene : cur);
  const next = () => setStep((s) => Math.min(STEPS.length - 1, s + 1));
  const back = () => {
    if (!saved) return setStep((s) => Math.max(0, s - 1));
    setError(null);
    setScene((s) => Math.max(0, s - 1));
  };
  // Android 뒤로 버튼은 이전 단계로 (첫 단계에서만 앱을 나간다).
  useBack(() => {
    if (saving) return true;
    if (saved ? scene === 0 : step === 0) return false;
    back();
    return true;
  });

  /** 저장하거나 넘어가는 동안 버튼을 막고, 실패하면 이유를 보인다 */
  const run = async (by: 'allow' | 'skip', job: () => Promise<string | null>) => {
    setSaving(by);
    setError(null);
    const err = await job();
    if (err) setError(err);
    return !err;
  };
  /** 알림 단계를 마쳤다 → 저장하고 튜토리얼로 */
  const decide = async (allowed: boolean, by: 'allow' | 'skip') => {
    const ok = await run(by, () => onSave(toResult(answers, allowed)));
    setSaving(null);
    if (ok) setSaved(true);
  };
  /** 홈으로. 성공하면 루트가 탭으로 바꾼다 */
  const finish = async () => {
    if (!(await run('allow', onFinish))) setSaving(null);
  };
  const allow = async () => {
    setSaving('allow'); // 허용 창이 뜨기 전에 또 누르면 저장도 두 번 된다
    decide(replay || (await requestPermission().catch(() => false)), 'allow');
  };
  const top = <TopBar title={`${step + 1}/${STEPS.length}`} onBack={step === 0 ? undefined : () => !saving && back()} />;
  const nextButton = (disabled = false) => <Button title={t.common.next} disabled={disabled} onPress={() => settled() && next()} />;
  const errorLine = error && <ErrorText>{error}</ErrorText>;

  const page = (): { body: ReactNode; footer: ReactNode } => {
    switch (cur) {
      case 'lang':
        return {
          body: (
            <LanguageStep langs={answers.langs} onChange={(x) => set({ langs: x })} />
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
        return { body: <AutoSaveStep on={answers.autoSave} onChange={(autoSave) => set({ autoSave })} />, footer: nextButton(answers.autoSave === null) };
      case 'goal':
        return {
          body: (
            <GoalStep
              value={answers.quizSize}
              onChange={(quizSize) => set({ quizSize })}
              hasDeck={langs.some((lang) => !answers.noDeck.includes(lang))}
            />
          ),
          footer: nextButton(),
        };
      case 'notify':
        return !NOTIFY_SUPPORTED
          ? {
              body: (
                <>
                  <Heading title={t.onboarding.notify.webTitle} />
                  <T v="sub">{t.onboarding.notify.webSub}</T>
                  {errorLine}
                </>
              ),
              footer: <Button title={t.onboarding.notify.start} loading={!!saving} onPress={() => decide(false, 'skip')} />,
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
                    loading={saving === 'allow'}
                    disabled={saving === 'skip'}
                    onPress={() => settled() && allow()}
                  />
                  <Button
                    title={t.onboarding.notify.skip}
                    kind="ghost"
                    loading={saving === 'skip'}
                    disabled={saving === 'allow'}
                    onPress={() => settled() && decide(false, 'skip')}
                  />
                </>
              ),
            };
    }
  };
  if (saved && scene < SCENES.length) {
    const end = () => (extras.length ? setScene(SCENES.length) : finish());
    return (
      <Tutorial
        at={scene}
        lang={langs[0]}
        picks={picks}
        onPick={setPicks}
        onNext={() => (scene === SCENES.length - 1 ? end() : setScene(scene + 1))}
        onBack={scene ? back : undefined}
        onSkip={end}
        saving={!!saving}
        error={errorLine}
      />
    );
  }
  const extra = extras[scene - SCENES.length];
  if (saved && extra === 'shortcut')
    return (
      <ShortcutStep
        lang={langs[0]}
        onBack={() => !saving && back()}
        onNext={() => settled() && (extras.length > scene - SCENES.length + 1 ? setScene(scene + 1) : finish())}
        saving={!!saving}
        error={errorLine}
      />
    );
  if (saved)
    return (
      <Page
        key="report"
        scroll={false}
        top={<TopBar line={false} onBack={() => !saving && back()} />}
        overlay={<ReportStep />}
        footer={
          <>
            {errorLine}
            <Button title={t.onboarding.notify.start} loading={!!saving} onPress={() => settled() && finish()} />
          </>
        }
      >
        {null}
      </Page>
    );
  const { body, footer } = page();

  return (
    // key: 단계마다 스크롤을 맨 위에서 시작
    <Page key={cur} top={top} footer={footer} contentStyle={{ gap: 24 }}>
      {body}
    </Page>
  );
}
