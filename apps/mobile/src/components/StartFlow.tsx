// 계정이 없을 때의 처음 화면: 로고와 [회원가입] [로그인]. 회원가입(개인정보 동의 포함)을 마치면 온보딩(app/onboarding.tsx)으로 간다
//   동의하고 가입을 누르기 전에는 계정을 만들지 않는다. 봇이나 바로 나간 방문자마다 빈 계정이 생기지 않는다
//   로그인으로 들어오면 그 계정에 남은 것부터 이어진다 (동의 → 온보딩 → 홈)
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';

import { EmailPasswordForm } from '@/components/EmailPasswordForm';
import { SignupPage } from '@/components/SignupPage';
import { Button, Page, Sheet, T } from '@/components/ui';
import { t } from '@/i18n';
import { useBack } from '@/lib/back';
import type { ConsentKey } from '@/lib/consent';
import { logInstall } from '@/lib/install-log';

/** onReady — 이미 만들어 둔 익명 계정으로 가입했을 때. 계정이 그대로라 프로필을 다시 읽어야 온보딩으로 넘어간다 */
export function StartFlow({ onReady }: { onReady?: () => Promise<string | null> }) {
  const [signup, setSignup] = useState(false);
  /** 로그인 시트에 미리 넣을 이메일. null이면 닫힘 */
  const [login, setLogin] = useState<string | null>(null);
  // 첫 화면에 다녀와도 적던 이메일과 체크는 남긴다 (PW는 다시 적는다)
  const [email, setEmail] = useState('');
  const [consents, setConsents] = useState<ConsentKey[]>([]);
  const [saving, setSaving] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);

  useEffect(() => {
    logInstall({ name: 'install_opened' });
  }, []);
  useBack(() => {
    if (saving) return true;
    if (!signup) return false;
    setSignup(false);
    return true;
  });

  return (
    <>
      {signup ? (
        <SignupPage
          email={email}
          onEmail={setEmail}
          consents={consents}
          onConsents={setConsents}
          saving={saving}
          onSaving={setSaving}
          onReady={onReady}
          onLogin={setLogin}
          onBack={() => setSignup(false)}
        />
      ) : (
        <Welcome onSignup={() => setSignup(true)} onLogin={() => setLogin('')} />
      )}
      {/* 로그인하는 중에 닫으면 실패해도 알 수 없고, 닫았는데 로그인되기도 한다 */}
      <Sheet visible={login !== null} onClose={() => !loggingIn && setLogin(null)} title={t.start.login}>
        <T v="text">{t.start.loginBody}</T>
        {/* 성공하면 세션이 바뀌어 루트가 그 계정의 화면으로 바꾼다 */}
        <EmailPasswordForm mode="login" initialEmail={login ?? ''} onBusy={setLoggingIn} onDone={() => setLogin(null)} />
      </Sheet>
    </>
  );
}

/** 로고는 스플래시와 같은 그림과 크기. 그림에 여백이 있어 이름을 당겨 붙인다 */
function Welcome({ onSignup, onLogin }: { onSignup: () => void; onLogin: () => void }) {
  const dark = useColorScheme() === 'dark';
  return (
    <Page
      scroll={false}
      footer={
        <>
          <Button title={t.start.signup} settle onPress={onSignup} />
          <Button title={t.start.login} kind="ghost" settle onPress={onLogin} />
        </>
      }
    >
      <View style={styles.center}>
        <Image
          source={dark ? require('@/assets/images/splash-icon-dark.png') : require('@/assets/images/splash-icon.png')}
          style={styles.logo}
          contentFit="contain"
          accessible={false}
        />
        <T v="display" style={{ marginTop: -36 }}>
          Pullin’
        </T>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 200, height: 200 },
});
