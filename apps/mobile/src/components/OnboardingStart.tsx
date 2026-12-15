// 온보딩 0-1을 계정 없이 그리는 화면 (session.tsx status 'none')
//   '다음'을 누르면 그때 익명 계정을 만들고(start), 고른 언어를 넘겨 onboarding 0-2부터 이어간다.
//   봇·바로 나간 방문자는 '다음'을 누르지 않으니 계정이 생기지 않음 (12/14)
//   0-1 화면 모양은 onboarding.tsx와 같은 LanguageStep을 쓴다
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Checkbox, ErrorText, ListItem, Logo, Page, T, useColors } from '@/components/ui';
import { logEvent } from '@/lib/events';
import { setDraftLangs } from '@/lib/onboarding-draft';
import { LANGUAGES } from '@/lib/profile';
import { useSessionState } from '@/lib/session';

export function OnboardingStart() {
  const { start } = useSessionState();
  const [langs, setLangs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = async () => {
    setBusy(true);
    setError(null);
    setDraftLangs(langs);
    const err = await start();
    if (err) {
      setBusy(false);
      return setError(`시작하지 못했어요. 잠시 뒤 다시 눌러 주세요. (${err})`);
    }
    // 계정이 생긴 뒤라 이벤트를 남길 수 있음. 이 화면은 곧 onboarding 0-2로 바뀐다
    logEvent('onboarding_step', { step: '0-1', action: 'next' });
  };

  return (
    <Page
      top={<FirstTop />}
      footer={<Button title="다음" disabled={!langs.length} loading={busy} onPress={next} />}
      contentStyle={{ gap: 24 }}
    >
      <LanguageStep langs={langs} onChange={setLangs} />
      {error && <ErrorText>{error}</ErrorText>}
    </Page>
  );
}

/** 0-1 학습 언어 선택 본문 — 계정 전(OnboardingStart)·후(onboarding 뒤로 가기) 같은 모양 */
export function LanguageStep({ langs, onChange }: { langs: string[]; onChange: (langs: string[]) => void }) {
  const toggle = (code: string) => onChange(langs.includes(code) ? langs.filter((x) => x !== code) : [...langs, code]);
  return (
    <>
      <Heading title="어떤 언어를 공부하나요?" sub="1개 이상 골라주세요" />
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
      {Platform.OS === 'web' && (
        <T v="caption">로그인 없이 쓰는 계정이라, 브라우저 데이터(쿠키·사이트 데이터)를 지우면 저장한 표현도 사라져요.</T>
      )}
    </>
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
