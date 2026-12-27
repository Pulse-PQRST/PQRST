// F5 검토 상세 — 캡처 상태에 따라 화면을 고른다
//   고르기(Picker, 자동 저장 뒤 남은 후보도) · 실패·멈춤(Failed) · 분석 중 · 이미 저장됨(AlreadySaved). 스크린샷은 '인식 영역 다시 지정' → 잘라서 다시 분석
//   화면 부품은 src/components/capture/
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { CropScreen } from '@/components/ImageTools';
import { Button, Card, Center, ErrorText, Loading, Page, T, TopBar } from '@/components/ui';
import { t } from '@/i18n';
import { ask, tell } from '@/lib/ask';
import { useClose } from '@/lib/back';
import { captureErrorMessage, type CropRect, reanalyzeWithCrop } from '@/lib/capture-client';
import { isNetworkError } from '@/lib/connection';
import { errorMessage } from '@/lib/errors';
import { useInbox } from '@/lib/inbox';
import { type Capture, dismiss, fetchCapture, inboxState, markReviewed } from '@/lib/review';
import { supabase } from '@/lib/supabase';
import { useReconnected } from '@/lib/use-connection';

import { AlreadySaved, Failed } from '@/components/capture/Outcomes';
import { Picker } from '@/components/capture/Picker';
import { RecropCtx, SourceCard } from '@/components/capture/SourceCard';
import type { CloseFn } from '@/components/capture/model';

export default function CaptureDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { refresh: refreshInbox } = useInbox();
  const [capture, setCapture] = useState<Capture | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetchCapture(id)
        .then((x) => {
          setCapture(x);
          setError(null);
        })
        .catch((e) => setError(errorMessage(e))),
    [id],
  );

  useEffect(() => {
    load();
  }, [load]);
  useReconnected(load);

  const state = capture ? inboxState(capture) : null;
  useEffect(() => {
    if (state !== 'analyzing') return;
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [state, load]);

  const leave = useClose();
  const tellFailed = (title: string, e: unknown) =>
    tell(title, isNetworkError(e) ? t.errors.network : t.errors.generic, t.common.confirm);
  /** 목록으로 — saved가 있으면 5-5 토스트. 확인 표시를 남기지 못하면 알리고 나간다 (목록에 남아 다시 할 수 있다) */
  const close: CloseFn = async (opts = {}) => {
    if (opts.reviewed && capture) {
      try {
        await markReviewed(capture.id);
      } catch (e) {
        await tellFailed(t.errors.saveFailed, e);
      }
    }
    refreshInbox();
    const { saved } = opts;
    leave(saved ? () => router.dismissTo({ pathname: '/review', params: { saved: String(saved) } }) : undefined);
  };

  const remove = async () => {
    const ok = await ask(t.capture.detail.deleteTitle, t.capture.detail.deleteBody, t.common.delete, {
      destructive: true,
    });
    if (!ok) return;
    try {
      if (capture) await dismiss(capture.id);
    } catch (e) {
      return tellFailed(t.errors.deleteFailed, e);
    }
    close();
  };

  const top = <TopBar title={t.capture.detail.title} onBack={() => router.back()} right={{ label: t.common.delete, onPress: remove }} />;

  // 영역 다시 지정 → 다시 인식
  const [cropUri, setCropUri] = useState<string | null>(null);
  const [cropBusy, setCropBusy] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);
  const recrop = async (crop: CropRect) => {
    if (!capture || !cropUri) return;
    setCropBusy(true);
    const jwt = (await supabase.auth.getSession()).data.session?.access_token ?? '';
    const r = await reanalyzeWithCrop(jwt, { captureId: capture.id, uri: cropUri, crop });
    setCropBusy(false);
    if (!r.ok) {
      setCropUri(null);
      return setCropError(
        r.code === 'already_reviewed' || r.code === 'not_retryable' || r.code === 'already_saved'
          ? t.capture.detail.recropUnavailable
          : captureErrorMessage(r.code),
      );
    }
    setCropError(null);
    setCropUri(null);
    refreshInbox();
    load();
  };
  // 이미 저장한 표현이 있으면(자동 저장·중복 재저장) 다시 분석하면 같은 뜻이 또 재저장(Again)돼서 막음 (서버도 409)
  const canRecrop =
    !!capture?.image_path &&
    state !== 'analyzing' &&
    !capture?.reviewed_at &&
    !capture?.dismissed_at &&
    capture?.status !== 'duplicate' &&
    !capture?.candidates.some((x) => x.state === 'saved');

  // 한 번 불러온 뒤에 확인이 실패한 것은 다음 확인을 기다린다
  if (error && !capture)
    return (
      <Page top={top}>
        <ErrorText>{error}</ErrorText>
        <Button title={t.common.retry} kind="secondary" onPress={load} />
      </Page>
    );
  if (capture === undefined) return <Loading />;
  if (capture === null)
    return (
      <Page top={top}>
        <Center>
          <T v="sub">{t.errors.notFound}</T>
        </Center>
      </Page>
    );

  const body =
    state === 'pending' || (state === 'auto_saved' && capture.candidates.some((x) => x.state === 'pending')) ? (
      <Picker capture={capture} top={top} onClose={close} />
    ) : state === 'failed' || state === 'stuck' ? (
      <Failed capture={capture} top={top} stuck={state === 'stuck'} onClose={close} onRetried={() => close()} />
    ) : state === 'analyzing' ? (
      <Page top={top}>
        <SourceCard capture={capture} />
        <Card tone="fill" style={{ alignItems: 'center', paddingVertical: 24 }}>
          <ActivityIndicator />
          <T v="sub">{t.capture.detail.analyzing}</T>
        </Card>
      </Page>
    ) : (
      <AlreadySaved capture={capture} top={top} onClose={close} />
    );

  return (
    <RecropCtx.Provider value={canRecrop ? setCropUri : null}>
      {cropError ? (
        <View style={{ flex: 1 }}>
          {body}
          <View style={styles.cropError}>
            <ErrorText>{cropError}</ErrorText>
          </View>
        </View>
      ) : (
        body
      )}
      {cropUri && (
        <CropScreen uri={cropUri} visible onClose={() => setCropUri(null)} onConfirm={recrop} busy={cropBusy} />
      )}
    </RecropCtx.Provider>
  );
}

const styles = StyleSheet.create({
  cropError: { position: 'absolute', left: 20, right: 20, bottom: 96 },
});
