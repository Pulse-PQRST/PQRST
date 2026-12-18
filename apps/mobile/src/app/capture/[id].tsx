// F5 검토 상세 — 캡처 상태에 따라 화면을 고른다
//   고르기(Picker) · 실패·멈춤(Failed) · 분석 중 · 이미 저장됨(AlreadySaved). 스크린샷은 '인식 영역 다시 지정' → 잘라서 다시 분석
//   화면 부품은 src/components/capture/
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { CropScreen } from '@/components/ImageTools';
import { Card, Center, ErrorText, Loading, Page, T, TopBar } from '@/components/ui';
import { ask } from '@/lib/ask';
import { captureErrorMessage, type CropRect, reanalyzeWithCrop } from '@/lib/capture-client';
import { errorMessage } from '@/lib/errors';
import { useInbox } from '@/lib/inbox';
import { type Capture, dismiss, fetchCapture, inboxState, markReviewed } from '@/lib/review';
import { supabase } from '@/lib/supabase';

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
        .then(setCapture)
        .catch((e) => setError(errorMessage(e))),
    [id],
  );

  useEffect(() => {
    load();
  }, [load]);

  const state = capture ? inboxState(capture) : null;
  useEffect(() => {
    if (state !== 'analyzing') return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [state, load]);

  /** 목록으로 — saved가 있으면 5-5 토스트 */
  const close: CloseFn = async (opts = {}) => {
    if (opts.reviewed && capture) await markReviewed(capture.id).catch(() => {});
    refreshInbox();
    if (opts.saved) router.dismissTo({ pathname: '/review', params: { saved: String(opts.saved) } });
    else router.back();
  };

  const remove = async () => {
    const ok = await ask('이 항목을 삭제할까요?', '검토 목록에서 사라지고, 고르지 않은 표현은 저장되지 않아요.', '삭제', {
      destructive: true,
    });
    if (!ok) return;
    if (capture) await dismiss(capture.id).catch(() => {});
    close();
  };

  const top = <TopBar title="표현 고르기" onBack={() => router.back()} right={{ label: '삭제', onPress: remove }} />;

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
          ? '지금은 다시 인식할 수 없어요.'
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

  if (error)
    return (
      <Page top={top}>
        <ErrorText>{error}</ErrorText>
      </Page>
    );
  if (capture === undefined) return <Loading />;
  if (capture === null)
    return (
      <Page top={top}>
        <Center>
          <T v="sub">찾을 수 없어요.</T>
        </Center>
      </Page>
    );

  const body =
    state === 'pending' ? (
      <Picker capture={capture} top={top} onClose={close} />
    ) : state === 'failed' || state === 'stuck' ? (
      <Failed capture={capture} top={top} stuck={state === 'stuck'} onClose={close} onRetried={() => close()} />
    ) : state === 'analyzing' ? (
      <Page top={top}>
        <SourceCard capture={capture} />
        <Card tone="fill" style={{ alignItems: 'center', paddingVertical: 24 }}>
          <ActivityIndicator />
          <T v="sub">분석 중이에요 · 보통 12초쯤 걸려요</T>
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
