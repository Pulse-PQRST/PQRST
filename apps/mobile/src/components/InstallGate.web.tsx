// iPhone의 브라우저에서 임시 웹앱을 열면 가입 대신 '홈 화면에 추가'를 안내한다
//   홈 화면 앱은 로그인을 따로 저장해서, 브라우저에서 가입하면 홈 화면 앱에서 다시 로그인해야 한다. 알림도 홈 화면 앱에만 온다
import { type ReactNode, useState } from 'react';
import { Linking, View } from 'react-native';

import { t } from '@/i18n';
import { iphoneWeb, kakaoExternal } from '@/lib/iphone-web';

import { FirstTop, Heading, TextLink } from './FirstScreen';
import { Button, Page, T, useColors } from './ui';

const standalone = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;

export function InstallGate({ children }: { children: ReactNode }) {
  const c = useColors();
  const [where] = useState(() => iphoneWeb(navigator.userAgent, standalone()));
  const [skipped, setSkipped] = useState(false);
  const [copied, setCopied] = useState(false);
  if (where === 'ready' || skipped) return children;

  const s = t.install;
  const copy = () => navigator.clipboard?.writeText(location.origin).then(() => setCopied(true), () => {});
  const safari = where === 'safari';
  return (
    <Page
      top={<FirstTop />}
      contentStyle={{ gap: 24 }}
      footer={
        safari ? undefined : where === 'kakao' ? (
          <Button title={s.openSafari} onPress={() => Linking.openURL(kakaoExternal(location.origin))} />
        ) : (
          <Button title={copied ? s.copied : s.copy} onPress={copy} />
        )
      }
    >
      <Heading title={safari ? s.title : s.safariTitle} sub={safari ? s.sub : s.safariSub} />
      {safari ? (
        <View style={{ gap: 16 }}>
          {s.steps.map((step, i) => (
            <View key={step} style={{ flexDirection: 'row', gap: 12 }}>
              <T v="item" style={{ color: c.sub }}>
                {i + 1}
              </T>
              <T v="item" style={{ flex: 1 }}>
                {step}
              </T>
            </View>
          ))}
        </View>
      ) : (
        <T v="text" selectable>
          {location.origin}
        </T>
      )}
      <TextLink label={s.skip} onPress={() => setSkipped(true)} />
    </Page>
  );
}
