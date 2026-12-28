// 계정: ID(이메일)·PW 입력 — 회원가입, 로그인, 이메일 연결(백업)
//   회원가입: 처음 화면의 회원가입(SignupPage). 버튼이 화면 아래에 있어 useEmailPassword를 바로 쓴다. 익명 계정을 만들고 ID·PW를 바로 붙인다 (session.signUp → /link-email, 확인 메일 없음)
//   로그인: 처음 화면(StartFlow). ID·PW로 그 기록에 들어온다 (앱을 지웠거나 기기를 바꿨을 때)
//   연결: 설정 → 이메일 연결. 지금 익명 계정에 ID·PW를 붙인다 (/link-email). 같은 user id 그대로라 기록이 이어진다
//   입력 검사는 ID가 이메일 형식인지만 본다. PW 최소 길이는 Supabase Auth 규칙이라 서버와 같은 값으로 제출할 때 알려 준다
import { useRef, useState } from 'react';
import { type TextInputInstance, View } from 'react-native';

import { t } from '@/i18n';
import { isNetworkError } from '@/lib/connection';
import { logInstall } from '@/lib/install-log';
import { linkEmail } from '@/lib/link-email';
import { useSessionState } from '@/lib/session';
import { supabase } from '@/lib/supabase';

import { Button, ErrorText, Field, Input } from './ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Supabase Auth 최소 길이 (supabase/functions/_shared/link_email.ts와 같다) */
const PASSWORD_MIN = 6;

/** link-email 오류 코드 → 문구 (모르는 코드는 mode별 기본 문구) */
const LINK_ERRORS: Record<string, string> = {
  email_taken: t.settings.email.emailTaken,
  already_linked: t.settings.email.alreadyLinked,
  invalid_email: t.settings.email.invalidId,
  invalid_password: t.settings.email.invalidPassword(PASSWORD_MIN),
  network: t.errors.network,
  relogin: t.settings.email.relogin,
};

/** 정말 틀렸을 때만 'ID 또는 PW가 맞지 않아요' */
function loginError(err: { status?: number }): string {
  if (isNetworkError(err)) return t.errors.network;
  return err.status === 400 ? t.settings.email.loginFailed : t.settings.email.loginUnavailable;
}

type Mode = 'signup' | 'login' | 'link';

/**
 * mode 'signup' — 새 계정 만들기. afterCreate로 동의한 시각까지 저장한 뒤 넘어간다
 * mode 'login'  — ID·PW로 들어옴 (처음 화면)
 * mode 'link'   — 지금 익명 계정에 ID·PW를 붙임 (설정 → 이메일 연결)
 */
interface Options {
  mode: Mode;
  onDone: (email: string) => void;
  /** signup에서만: 계정이 생긴 뒤 같이 저장할 것 (동의한 시각) */
  afterCreate?: (userId: string) => Promise<string | null>;
  /** 처리 중에 화면의 다른 버튼을 막을 때 */
  onBusy?: (busy: boolean) => void;
  /** 입력 칸 말고 더 채워야 하는 것이 남았으면 false (회원가입의 동의). 키보드의 '완료'로도 보내지 않는다 */
  ready?: boolean;
  initialEmail?: string;
  /** 적는 이메일을 바깥에서도 기억할 때 */
  onEmail?: (email: string) => void;
  /** signup에서 이미 있는 이메일일 때 [로그인하기]. 적은 이메일을 넘긴다 */
  onLogin?: (email: string) => void;
}

/** 입력 칸(fields), 오류(notice), 제출 버튼에 넘길 것(submit, busy, valid) */
export function useEmailPassword({ mode, onDone, afterCreate, onBusy, ready = true, initialEmail = '', onEmail, onLogin }: Options) {
  const { signUp } = useSessionState();
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const passwordRef = useRef<TextInputInstance>(null);
  const [busy, setBusyState] = useState(false);
  const setBusy = (b: boolean) => {
    setBusyState(b);
    onBusy?.(b);
  };
  const [error, setError] = useState<string | null>(null);
  /** 이미 가입돼 있어 가입하지 못한 이메일. [로그인하기]를 보인다 */
  const [taken, setTaken] = useState<string | null>(null);
  // ID 형식 안내는 칸을 벗어난 뒤부터 — 치는 도중에 빨간 글씨가 뜨지 않게
  const [idTouched, setIdTouched] = useState(false);
  const e = email.trim().toLowerCase();
  const idOk = EMAIL_RE.test(e);
  const idError = idTouched && e.length > 0 && !idOk ? t.settings.email.invalidId : null;
  const valid = idOk && password.length > 0 && ready;
  const isNew = mode !== 'login';

  const submit = async () => {
    setIdTouched(true);
    if (!valid || busy) return;
    if (isNew && password.length < PASSWORD_MIN) return setError(t.settings.email.invalidPassword(PASSWORD_MIN));
    setBusy(true);
    setError(null);
    setTaken(null);
    if (mode === 'signup') {
      const err = await signUp(e, password, afterCreate);
      logInstall({ name: 'account_submit', mode, result: err?.code ?? 'ok' });
      setBusy(false);
      if (err?.code === 'relogin') return setError(t.settings.email.signUpRelogin);
      if (err?.code === 'already_linked') {
        setTaken(e);
        return setError(t.settings.email.signUpAlready);
      }
      if (err?.code === 'save_failed') return setError(err.detail ?? t.settings.email.signUpFailed);
      if (err?.code === 'email_taken' && onLogin) {
        setTaken(e);
        return setError(t.settings.email.emailTakenLogin);
      }
      if (err) return setError(LINK_ERRORS[err.code] ?? t.settings.email.signUpFailed);
      // 성공하면 세션이 'ready'가 되어 루트가 온보딩으로 바꾼다
      return onDone(e);
    }
    if (mode === 'link') {
      const linked = await linkEmail(e, password);
      setBusy(false);
      if ('code' in linked) return setError(LINK_ERRORS[linked.code] ?? t.settings.email.linkFailed);
      return onDone(linked.email);
    }
    const { error: err } = await supabase.auth.signInWithPassword({ email: e, password });
    logInstall({ name: 'account_submit', mode, result: err ? (err.code ?? 'failed') : 'ok' });
    setBusy(false);
    if (err) return setError(loginError(err));
    onDone(e);
  };

  const idInput = (
    <Input
      value={email}
      onChangeText={(v) => {
        setEmail(v);
        onEmail?.(v);
        setError(null); // 전에 적은 ID에 대한 오류라 고치면 지운다
      }}
      onBlur={() => setIdTouched(true)}
      placeholder={t.settings.email.idExample}
      accessibilityLabel={t.settings.email.id}
      autoCapitalize="none"
      autoCorrect={false}
      keyboardType="email-address"
      textContentType={isNew ? 'emailAddress' : 'username'}
      editable={!busy}
      nextRef={passwordRef}
    />
  );
  const passwordInput = (
    <Input
      inputRef={passwordRef}
      value={password}
      onChangeText={(v) => {
        setPassword(v);
        if (!taken) setError(null); // 이미 있는 ID라는 오류는 ID를 고쳐야 풀린다
      }}
      placeholder={
        mode === 'signup'
          ? t.start.passwordRule(PASSWORD_MIN)
          : isNew
            ? t.settings.email.newPassword(PASSWORD_MIN)
            : t.settings.email.password
      }
      accessibilityLabel={t.settings.email.password}
      secureTextEntry
      textContentType={isNew ? 'newPassword' : 'password'}
      editable={!busy}
      returnKeyType="done"
      onSubmitEditing={submit}
    />
  );
  const idNotice = idError && <ErrorText>{idError}</ErrorText>;

  const fields =
    mode === 'signup' ? (
      <>
        <Field label={t.settings.email.id}>
          {idInput}
          {idNotice}
        </Field>
        <Field label={t.settings.email.password}>{passwordInput}</Field>
      </>
    ) : (
      <>
        {idInput}
        {idNotice}
        {passwordInput}
      </>
    );
  const notice = (
    <>
      {error && <ErrorText>{error}</ErrorText>}
      {taken && taken === e && onLogin && (
        <Button title={t.settings.email.goLogin} kind="secondary" disabled={busy} onPress={() => onLogin(taken)} />
      )}
    </>
  );
  return { fields, notice, submit, busy, valid };
}

/** 로그인·연결: 입력 칸 바로 아래에 버튼 */
export function EmailPasswordForm(props: Options & { mode: 'login' | 'link' }) {
  const { fields, notice, submit, busy, valid } = useEmailPassword(props);
  return (
    <View style={{ gap: 12 }}>
      {fields}
      {notice}
      <Button
        title={props.mode === 'link' ? t.settings.email.link : t.settings.email.login}
        loading={busy}
        disabled={!valid}
        onPress={submit}
      />
    </View>
  );
}
