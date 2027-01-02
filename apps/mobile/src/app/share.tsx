// Android 공유 받기 화면 (F1·F2). 글을 고르는 규칙은 iPhone 공유 시트와 같이 쓴다(lib/share-text.ts)
//   텍스트 1문장·300자 이하 → 바로 보냄 → "보냈어요" → 원래 앱으로
//   2문장 이상이거나 300자 초과 → 문장 고르기(눌러서 선택, 300자 이하면 전체 선택) · '직접 고치기' → 편집창
//   10,000자가 넘는 글은 앞부분만, 50MB가 넘는 사진은 받지 않는다 (modules/share-intent)
//   사진 한 장 → 줄여서 바로 보냄 (2-4 '문질러 선택' 없음)
//   앱 세션(JWT)으로 보내지만 source는 share_* (H1 공유 지표). 보낸 뒤 returnToSourceApp
import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, View } from 'react-native';

import { Gulp } from '@/components/mascot/Gulp';
import { Button, Center, ErrorText, Input, Logo, Page, T, TopBar, useColors } from '@/components/ui';
import { deleteImage, returnToSourceApp, type SharePayload, takePendingShare } from '@/lib/android-share';
import { appAuth } from '@/lib/app-auth';
import { captureErrorMessage, type CaptureResult, resendUseless, sendCaptureImage, sendCaptureText } from '@/lib/capture-client';
import { newClientId } from '@/lib/id';
import { useScreenBack } from '@/lib/back';
import { logEvent } from '@/lib/events';
import { stripSharedUrls } from '@/lib/sentences';
import { planShareText, selectionProps } from '@/lib/share-text';
import { charCount, TEXT_MAX_CHARS } from '@/lib/text-limit';
import { useSentencePick } from '@/lib/use-sentence-pick';
import { t } from '@/i18n';
import { a11yCheckbox } from '@/lib/a11y';

const AUTO_CLOSE_MS = 900;

type Phase =
  | { kind: 'select' }
  | { kind: 'edit' }
  | { kind: 'sending' }
  | { kind: 'sent' }
  /** retry가 없으면 다시 보내도 안 되는 것 */
  | { kind: 'error'; message: string; retry?: () => void };

export default function ShareScreen() {
  const c = useColors();
  // 처음 렌더에서 한 번 꺼냄 (effect에서 setState 하지 않게)
  const [shared] = useState(() => {
    const p: SharePayload | null = takePendingShare();
    // 공유 시트로 온 글에는 출처 링크가 붙어 와서 뗀다 (링크뿐이면 빈 문자열 → 직접 붙여넣기)
    const text = p?.kind === 'text' ? stripSharedUrls(p.text) : '';
    return { payload: p, truncated: p?.kind === 'text' && !!p.truncated, ...planShareText(text) };
  });
  const clientId = useRef(newClientId());
  const pick = useSentencePick(shared);
  const [draft, setDraft] = useState('');
  const [phase, setPhase] = useState<Phase>(() =>
    shared.payload?.kind === 'error'
      ? { kind: 'error', message: shared.payload.code === 'image_too_large' ? t.share.imageTooLarge : t.errors.capture.imageUnsupported }
      : // 공유된 게 없거나 링크뿐이었으면 직접 붙여넣기
    !shared.payload || (shared.payload.kind === 'text' && !shared.text)
      ? { kind: 'edit' }
      : shared.select
        ? { kind: 'select' }
        : { kind: 'sending' },
  );
  // 보내는 중에 취소·뒤로 가기로 화면이 닫히면 결과가 와도 아무것도 안 함
  //   (안 그러면 900ms 뒤 router.back()·returnToSourceApp()이 그때 맨 위 화면을 닫고 앱을 뒤로 보냄)
  const gone = useRef(false);
  useEffect(
    () => () => {
      gone.current = true;
      // 보냈거나 취소했으니 받아 둔 사진 사본은 지운다
      if (shared.payload?.kind === 'image') deleteImage(shared.payload.uri);
    },
    [shared],
  );

  // 보내는 사이 다른 공유가 와서 그 화면이 위에 있으면 기다렸다가, 맨 위가 됐을 때 이 화면만 닫는다
  //   (바로 닫으면 router.back()이 위의 공유를 닫는다. 원래 앱으로는 위의 공유가 돌려보낸다)
  const focused = useIsFocused();
  const wasFocused = useRef(false);
  /** 한 번이라도 다른 화면에 가려졌거나 앱이 뒤로 갔는지. 그러면 원래 앱으로 돌려보내지 않는다 (이미 떠났고, 그사이 새 공유가 왔을 수 있다) */
  const covered = useRef(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') covered.current = true;
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (focused) wasFocused.current = true;
    else if (wasFocused.current) covered.current = true;
    if (phase.kind !== 'sent' || !focused) return;
    const timer = setTimeout(
      () => {
        if (gone.current) return;
        gone.current = true;
        router.back();
        if (!covered.current) returnToSourceApp();
      },
      covered.current ? 0 : AUTO_CLOSE_MS,
    );
    return () => clearTimeout(timer);
  }, [phase.kind, focused]);

  const done = (r: CaptureResult, resend: () => void) => {
    if (gone.current) return;
    if (r.ok) {
      setPhase({ kind: 'sent' });
      return;
    }
    logEvent('share_failed', { code: r.code, status: r.status, platform_share: 'android' });
    setPhase({ kind: 'error', message: captureErrorMessage(r.code), retry: resendUseless(r.code) ? undefined : resend });
  };

  const sendText = async (text: string) => {
    setPhase({ kind: 'sending' });
    done(await sendCaptureText(await appAuth(), { text, clientId: clientId.current, share: true }), () => sendText(text));
  };
  const sendImage = async (uri: string) => {
    setPhase({ kind: 'sending' });
    done(await sendCaptureImage(await appAuth(), { uri, clientId: clientId.current, share: true }), () => sendImage(uri));
  };

  // 열린 것을 남기고, 바로 보내는 경우(1문장 텍스트·사진)면 보낸다 — 한 번만
  //   고르기·편집으로 시작해도 남긴다. 안 그러면 취소가 열림보다 많아져 H1 수치가 틀린다
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const p = shared.payload;
    const chars = p?.kind === 'text' ? charCount(shared.text) : null;
    logEvent('share_opened', { kind: p?.kind ?? 'none', via: p?.via ?? null, chars });
    if (shared.over) logEvent('share_over_limit', { chars });
    if (p?.kind === 'error') logEvent('share_failed', { code: p.code, status: 0, platform_share: 'android' });
    if (phase.kind !== 'sending') return;
    if (p?.kind === 'image') sendImage(p.uri);
    else if (shared.text) sendText(shared.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancel = () => {
    gone.current = true;
    if (phase.kind !== 'sent') logEvent('share_cancelled', { phase: phase.kind });
    router.back();
    returnToSourceApp();
  };
  // Android 뒤로 버튼도 '취소'처럼 원래 앱으로 (안 그러면 Pullin’ 홈이 남음)
  useScreenBack(() => {
    cancel();
    return true;
  });

  const closing = phase.kind === 'sent' || (phase.kind === 'error' && !phase.retry);
  const top = <TopBar title={<Logo size={18} />} left={{ label: closing ? t.common.close : t.common.cancel, onPress: cancel }} />;

  if (phase.kind === 'sending' || phase.kind === 'sent')
    return (
      <Page top={top} scroll={false}>
        <Center>
          {phase.kind === 'sending' ? (
            <ActivityIndicator />
          ) : (
            <>
              <Gulp color={c.text} eyeColor={c.bg} slipColor={c.highlight} />
              <T v="heading">{t.common.sent}</T>
              <T v="sub" style={{ textAlign: 'center' }}>{t.share.sentSub}</T>
            </>
          )}
        </Center>
      </Page>
    );

  if (phase.kind === 'error')
    return (
      <Page top={top} footer={phase.retry && <Button title={t.common.resend} onPress={phase.retry} />}>
        <ErrorText>{phase.message}</ErrorText>
      </Page>
    );

  if (phase.kind === 'select') {
    const { picked, count, over } = pick;
    return (
      <Page
        top={top}
        footer={
          <>
            <T v="caption" style={over ? { color: c.error, fontWeight: '700' } : undefined}>
              {count}/{TEXT_MAX_CHARS}
              {over ? t.share.shorten : ''}
            </T>
            <View style={styles.row}>
              <Button
                title={t.common.editYourself}
                kind="secondary"
                style={{ flex: 1 }}
                onPress={() => {
                  setDraft(pick.text || shared.text);
                  setPhase({ kind: 'edit' });
                }}
              />
              <Button
                title={t.common.send}
                style={{ flex: 1 }}
                disabled={!count || over}
                onPress={() => {
                  logEvent('share_selection', selectionProps(picked, count, false));
                  sendText(pick.text);
                }}
              />
            </View>
          </>
        }
      >
        <T v="heading">{t.share.pickTitle}</T>
        <T v="sub">{t.share.pickSub(TEXT_MAX_CHARS)}</T>
        {shared.truncated && <T v="caption">{t.share.truncated}</T>}
        <View style={{ gap: 8 }}>
          {shared.sentences.map((s, i) => (
            <Pressable
              key={i}
              onPress={() => pick.toggle(i)}
              {...a11yCheckbox(picked[i])}
              style={[
                styles.sentence,
                picked[i] ? { borderColor: c.pen, borderWidth: 2 } : { borderColor: c.line },
              ]}
            >
              <T
                v="text"
                style={picked[i] ? { textDecorationLine: 'underline', textDecorationColor: c.pen } : { color: c.sub }}
              >
                {s}
              </T>
            </Pressable>
          ))}
        </View>
      </Page>
    );
  }

  // edit — 직접 고치기 · 공유된 글이 없을 때
  const count = charCount(draft);
  return (
    <Page
      top={top}
      footer={
        <Button
          title={t.common.send}
          disabled={!count || count > TEXT_MAX_CHARS}
          onPress={() => {
            if (shared.select) logEvent('share_selection', selectionProps(pick.picked, count, true));
            sendText(draft);
          }}
        />
      }
    >
      <T v="heading">{shared.text ? t.share.editTitle : t.share.pasteTitle}</T>
      <Input value={draft} onChangeText={setDraft} multiline autoFocus placeholder={t.share.inputPlaceholder} />
      <T v="caption" style={count > TEXT_MAX_CHARS ? { color: c.error, fontWeight: '700' } : undefined}>
        {count}/{TEXT_MAX_CHARS}
      </T>
    </Page>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  sentence: { borderWidth: 1, borderRadius: 12, padding: 12 },
});
