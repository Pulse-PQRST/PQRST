// F5 검토 상세 — 캡처 상태에 따라 화면을 고른다
//   고르기(Picker, 자동 저장한 뒤에도) · 실패·멈춤(Failed) · 분석 중 · 이미 저장됨(AlreadySaved). 스크린샷은 '인식 영역 다시 지정' → 잘라서 다시 분석
//   화면 부품은 src/components/capture/
import type { ImageRef } from 'expo-image-manipulator';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { CropScreen } from '@/components/ImageTools';
import { Button, Card, Center, ErrorText, Loading, Page, T, TopBar, useToast } from '@/components/ui';
import { t } from '@/i18n';
import { ask, tell } from '@/lib/ask';
import { useClose, useScreenBack } from '@/lib/back';
import { captureErrorMessage, type CropRect, reanalyzeWithCrop } from '@/lib/capture-client';
import { isNetworkError } from '@/lib/connection';
import { errorMessage } from '@/lib/errors';
import { useInbox } from '@/lib/inbox';
import { type Capture, dismiss, errorText, fetchCapture, inboxState, markReviewed, wasSaved } from '@/lib/review';
import { appAuth } from '@/lib/app-auth';
import { useReconnected } from '@/lib/use-connection';
import { useInOrder } from '@/lib/use-in-order';

import { AlreadySaved, Failed } from '@/components/capture/Outcomes';
import { Picker } from '@/components/capture/Picker';
import { RecropCtx, SourceCard } from '@/components/capture/SourceCard';
import type { CaptureTop, CloseFn, OutcomeProps } from '@/components/capture/model';

export default function CaptureDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { refresh: refreshInbox, drop } = useInbox();
  const [capture, setCapture] = useState<Capture | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const { begin, dropPending } = useInOrder();
  const load = useCallback(() => {
    const late = begin();
    return fetchCapture(id)
      .then((x) => {
        if (late()) return;
        setCapture(x);
        setError(null);
        return x;
      })
      .catch((e) => {
        if (!late()) setError(errorMessage(e));
      });
  }, [id, begin]);

  useEffect(() => {
    load();
  }, [load]);
  useReconnected(load);
  // 다시 부르는 동안은 처음처럼 기다리는 표시를 보인다
  const retry = () => {
    setError(null);
    load();
  };

  const state = capture ? inboxState(capture) : null;
  useEffect(() => {
    if (state !== 'analyzing') return;
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [state, load]);

  const leave = useClose();
  /** 지우거나 확인 표시를 남기고 나가는 중 */
  const [leaving, setLeaving] = useState<OutcomeProps['leaving']>(null);
  const tellFailed = (title: string, e: unknown) =>
    tell(title, isNetworkError(e) ? t.errors.network : t.errors.generic, t.common.confirm);
  /** 목록으로 — saved가 있으면 5-5 토스트. 확인 표시를 남기지 못하면 알리고 나간다 (목록에 남아 다시 할 수 있다) */
  const close: CloseFn = async (opts = {}) => {
    setLeaving(opts.dismissed ? 'delete' : 'close');
    let done = opts.saved !== undefined || opts.dismissed;
    if (opts.reviewed && capture) {
      try {
        await markReviewed(capture.id);
        done = true;
      } catch (e) {
        await tellFailed(t.errors.saveFailed, e);
      }
    }
    if (done) drop(id);
    refreshInbox();
    const { saved } = opts;
    leave(saved ? () => router.dismissTo({ pathname: '/review', params: { saved: String(saved) } }) : undefined);
  };

  const remove = async () => {
    const ok = await ask(t.capture.detail.deleteTitle, t.capture.detail.deleteBody, t.common.delete, {
      destructive: true,
    });
    if (!ok || !capture) return;
    setLeaving('delete');
    try {
      await dismiss(capture.id);
    } catch (e) {
      setLeaving(null);
      return tellFailed(t.errors.deleteFailed, e);
    }
    close({ dismissed: true });
  };

  // 직접 적은 표현이나 고친 뜻이 있으면 나가기 전에 묻는다 (편집 화면과 같게). 그동안은 밀어서 닫을 수 없다
  const [dirty, setDirty] = useState(false);
  const back = async () => {
    if (dirty && !leaving) {
      const discard = await ask(t.capture.detail.discardTitle, t.capture.detail.discardBody, t.capture.detail.discard, {
        destructive: true,
        cancel: t.capture.detail.keepPicking,
      });
      if (!discard) return;
    }
    router.back();
  };
  useScreenBack(() => {
    back();
    return true;
  });

  const top: CaptureTop = (busy) => (
    <TopBar
      title={t.capture.detail.title}
      onBack={back}
      right={capture ? { label: t.common.delete, onPress: remove, disabled: busy || !!leaving } : undefined}
    />
  );

  // 영역 다시 지정 → 다시 인식
  const [cropUri, setCropUri] = useState<string | null>(null);
  const [cropBusy, setCropBusy] = useState(false);
  const toast = useToast();
  // 다시 인식하면 후보를 새로 받아 직접 적은 것이 사라진다 → 나갈 때처럼 먼저 묻는다
  const openCrop = async (uri: string) => {
    const ok =
      !dirty ||
      (await ask(t.capture.detail.recropTitle, t.capture.detail.discardBody, t.capture.detail.recrop, { destructive: true }));
    if (ok) setCropUri(uri);
  };
  const recrop = async (crop: CropRect, image: ImageRef) => {
    if (!capture || !cropUri) return;
    setCropBusy(true);
    const r = await reanalyzeWithCrop(await appAuth(), { captureId: capture.id, image, crop });
    setCropBusy(false);
    if (!r.ok) {
      setCropUri(null);
      const shown = toast.show(
        r.code === 'already_reviewed' || r.code === 'not_retryable' || r.code === 'already_saved'
          ? t.capture.detail.recropUnavailable
          : r.code.startsWith('llm_')
            ? errorText({ error: r.code, analyzed_at: null }, Date.now())
            : captureErrorMessage(r.code),
        'error',
      );
      // 답만 못 받고 서버는 다시 분석하고 있을 수 있다. 그러면 지금 보이는 후보는 지워져서 저장되지 않는다
      const latest = await load();
      if (latest && inboxState(latest) === 'analyzing') toast.hide(shown);
      return;
    }
    setCropUri(null);
    refreshInbox();
    // 새로 받을 때까지 비운다. 옛 후보는 서버에서 지워져 골라도 저장되지 않는다
    dropPending();
    setCapture(undefined);
    setError(null);
    load();
  };
  // 이미 저장한 표현이 있으면(자동 저장·중복 재저장) 다시 분석하면 같은 뜻이 또 재저장(Again)돼서 막음 (서버도 409)
  const canRecrop =
    !!capture?.image_path &&
    state !== 'analyzing' &&
    !capture?.reviewed_at &&
    !capture?.dismissed_at &&
    capture?.status !== 'duplicate' &&
    !capture?.candidates.some(wasSaved);

  // 한 번 불러온 뒤에 확인이 실패한 것은 다음 확인을 기다린다
  if (error && !capture)
    return (
      <Page top={top()}>
        <ErrorText>{error}</ErrorText>
        <Button title={t.common.retry} kind="secondary" onPress={retry} />
      </Page>
    );
  if (capture === undefined) return <Loading top={top()} />;
  if (capture === null)
    return (
      <Page top={top()}>
        <Center>
          <T v="sub">{t.errors.notFound}</T>
        </Center>
      </Page>
    );

  // 고른 것은 처음 받은 후보로 만들어 둔다. 그사이 다시 분석됐으면 새 후보로 처음부터
  const analysis = capture.analyzed_at;
  const body =
    state === 'pending' || state === 'auto_saved' ? (
      <Picker key={analysis} capture={capture} top={top} onClose={close} leaving={leaving} onDirty={setDirty} />
    ) : state === 'failed' || state === 'stuck' ? (
      <Failed
        key={analysis}
        capture={capture}
        top={top}
        stuck={state === 'stuck'}
        onClose={close}
        leaving={leaving}
        onDirty={setDirty}
        onRetryFailed={load}
      />
    ) : state === 'analyzing' ? (
      <Page top={top()}>
        <SourceCard capture={capture} />
        <Card tone="fill" style={{ alignItems: 'center', paddingVertical: 24 }}>
          <ActivityIndicator />
          <T v="sub">{t.capture.detail.analyzing}</T>
        </Card>
      </Page>
    ) : (
      <AlreadySaved capture={capture} top={top} onClose={close} leaving={leaving} />
    );

  return (
    <RecropCtx.Provider value={canRecrop ? openCrop : null}>
      <Stack.Screen options={{ gestureEnabled: !dirty }} />
      {body}
      {cropUri && (
        <CropScreen uri={cropUri} onClose={() => setCropUri(null)} onConfirm={recrop} busy={cropBusy} />
      )}
    </RecropCtx.Provider>
  );
}
