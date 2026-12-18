// 계정 — 이메일 연결(백업)·다른 기기에서 불러오기 (피드백 8번, 12/17)
//   익명 계정에 이메일을 붙이면 같은 user id 그대로 정식 계정이 됨(updateUser → 메일 6자리 코드 → verifyOtp email_change)
//   → 앱을 지우거나 기기를 바꿔도 '이메일로 불러오기'(signInWithOtp → 코드 → verifyOtp email)로 같은 기록에 들어옴
//   메일 템플릿에 {{ .Token }}이 있어야 함 (supabase/templates, 클라우드는 대시보드)
import { useState } from 'react';
import { View } from 'react-native';

import { supabase } from '@/lib/supabase';

import { Button, ErrorText, Input, T } from './ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function message(
  e: { message?: string; code?: string } | null | undefined,
  fallback: string,
  step: 'send' | 'verify',
): string {
  const m = e?.message ?? '';
  if (/rate limit|too many/i.test(m)) return '잠시 뒤 다시 시도해 주세요. (메일을 너무 자주 보냈어요)';
  if (/already.*(registered|exists)|email_exists/i.test(m + (e?.code ?? ''))) return '이미 다른 계정에 연결된 이메일이에요. 그 계정으로 불러오려면 앱 처음 화면의 "이메일로 불러오기"를 써 주세요.';
  if (step === 'verify' && /expired|invalid/i.test(m)) return '코드가 맞지 않거나 만료됐어요. 다시 보내 주세요.';
  if (step === 'send' && /invalid/i.test(m)) return '이메일 주소를 확인해 주세요.';
  if (/signups not allowed|user not found/i.test(m)) return '이 이메일로 연결된 기록이 없어요.';
  return m ? `${fallback} (${m})` : fallback;
}

/**
 * mode 'link'  — 지금 익명 계정에 이메일을 붙임 (설정 → 계정)
 * mode 'login' — 이메일에 연결된 계정으로 들어옴 (온보딩 첫 화면)
 */
export function EmailCodeForm({ mode, onDone }: { mode: 'link' | 'login'; onDone: (email: string) => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = EMAIL_RE.test(email.trim());

  const send = async () => {
    const e = email.trim().toLowerCase();
    if (!EMAIL_RE.test(e)) return;
    setBusy(true);
    setError(null);
    const r =
      mode === 'link'
        ? await supabase.auth.updateUser({ email: e })
        : await supabase.auth.signInWithOtp({ email: e, options: { shouldCreateUser: false } });
    setBusy(false);
    if (r.error) return setError(message(r.error, '메일을 보내지 못했어요', 'send'));
    setSentTo(e);
    setCode('');
  };

  const verify = async () => {
    if (!sentTo || code.trim().length < 6) return;
    setBusy(true);
    setError(null);
    const r = await supabase.auth.verifyOtp({
      email: sentTo,
      token: code.trim(),
      type: mode === 'link' ? 'email_change' : 'email',
    });
    setBusy(false);
    if (r.error) return setError(message(r.error, '확인하지 못했어요', 'verify'));
    onDone(sentTo);
  };

  return (
    <View style={{ gap: 12 }}>
      <Input
        value={email}
        onChangeText={(t) => {
          setEmail(t);
          if (sentTo) setSentTo(null);
        }}
        placeholder="이메일"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        editable={!busy}
        returnKeyType="send"
        onSubmitEditing={send}
      />
      {sentTo && (
        <>
          <T v="caption">{sentTo}로 보낸 6자리 코드를 입력해 주세요</T>
          <Input
            value={code}
            onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
            placeholder="코드 6자리"
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoFocus
            editable={!busy}
            onSubmitEditing={verify}
          />
        </>
      )}
      {error && <ErrorText>{error}</ErrorText>}
      {sentTo ? (
        <>
          <Button title="확인" loading={busy} disabled={code.length < 6} onPress={verify} />
          <Button title="코드 다시 보내기" kind="ghost" disabled={busy} onPress={send} />
        </>
      ) : (
        <Button title="코드 받기" loading={busy} disabled={!valid} onPress={send} />
      )}
    </View>
  );
}
