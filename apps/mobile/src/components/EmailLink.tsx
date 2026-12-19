// 계정: 이메일 연결(백업)과 다른 기기에서 불러오기
//   연결: 지금 익명 계정에 이메일·비밀번호를 붙인다 (/link-email, 확인 메일 없음). 같은 user id 그대로라 기록이 이어진다
//   불러오기: 이메일·비밀번호로 로그인해 그 기록으로 들어온다 (앱을 지웠거나 기기를 바꿨을 때)
import { useState } from 'react';
import { View } from 'react-native';

import { t } from '@/i18n';
import { supabase } from '@/lib/supabase';

import { Button, ErrorText, Input } from './ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN = 6;

const LINK_ERRORS: Record<string, string> = {
  email_taken: t.settings.email.emailTaken,
  already_linked: t.settings.email.alreadyLinked,
  invalid_email: t.settings.email.invalidEmail,
  invalid_password: t.settings.email.invalidPassword(PASSWORD_MIN),
};

/**
 * mode 'link'  — 지금 익명 계정에 이메일을 붙임 (설정 → 계정)
 * mode 'login' — 이메일에 연결된 계정으로 들어옴 (온보딩 첫 화면)
 */
export function EmailPasswordForm({ mode, onDone }: { mode: 'link' | 'login'; onDone: (email: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const e = email.trim().toLowerCase();
  const valid = EMAIL_RE.test(e) && password.length >= PASSWORD_MIN;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    if (mode === 'link') {
      const { data, error: err } = await supabase.functions.invoke('link-email', { body: { email: e, password } });
      if (err) {
        // 서버가 준 오류 코드 (FunctionsHttpError.context는 응답)
        const body = await (err as { context?: Response }).context?.json?.().catch(() => null);
        setBusy(false);
        return setError(LINK_ERRORS[body?.error] ?? t.settings.email.linkFailed);
      }
      // 비밀번호를 붙이면 서버가 기존 세션(refresh token)을 끊는다 → 방금 정한 이메일·비밀번호로 바로 다시 로그인.
      //   같은 user id라 기록은 그대로이고, 새 세션은 이메일이 있는 계정(is_anonymous false)
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email: e, password });
      setBusy(false);
      if (signInErr) return setError(t.settings.email.relogin);
      return onDone(data?.email ?? e);
    }
    const { error: err } = await supabase.auth.signInWithPassword({ email: e, password });
    setBusy(false);
    if (err) return setError(t.settings.email.loginFailed);
    onDone(e);
  };

  return (
    <View style={{ gap: 12 }}>
      <Input
        value={email}
        onChangeText={setEmail}
        placeholder={t.settings.email.email}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType={mode === 'link' ? 'emailAddress' : 'username'}
        editable={!busy}
        returnKeyType="next"
      />
      <Input
        value={password}
        onChangeText={setPassword}
        placeholder={mode === 'link' ? t.settings.email.newPassword(PASSWORD_MIN) : t.settings.email.password}
        secureTextEntry
        textContentType={mode === 'link' ? 'newPassword' : 'password'}
        editable={!busy}
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <Button title={mode === 'link' ? t.settings.email.link : t.settings.email.login} loading={busy} disabled={!valid} onPress={submit} />
    </View>
  );
}
