// 검토 상세의 원문 카드 — 텍스트(내가 공유한 글이라 밑줄, 고른 표현에는 형광) 또는 스크린샷 + 문장 번역 + '출처 · 시간'
//   스크린샷은 누르면 전체 화면 확대, 상세 화면이 허락하면(RecropCtx) '인식 영역 다시 지정' 링크
import { Image } from 'expo-image';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ZoomViewer } from '@/components/ImageTools';
import { Marked } from '@/components/Marked';
import { Button, Card, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import type { HighlightTarget } from '@/lib/highlight';
import { captureSourceLabel } from '@/lib/library';
import { type Capture, imageUrl } from '@/lib/review';
import { relativeTime } from '@/lib/dates';
import { joinTranslations } from '@/lib/text-match';
import { useReconnected } from '@/lib/use-connection';
import { useNow } from '@/lib/use-now';

/** 원문 카드의 '인식 영역 다시 지정' — 상세 화면이 정한 동작 (검토가 끝나지 않은 스크린샷일 때만) */
export const RecropCtx = createContext<((uri: string) => void) | null>(null);

/** 원문 카드 (회색) + 문장 번역 + '출처 · 시간'. highlight는 형광으로 칠할 표현 (없으면 저장했거나 AI가 추천한 것) */
export function SourceCard({ capture, highlight }: { capture: Capture; highlight?: HighlightTarget[] }) {
  const c = useColors();
  const [uri, setUri] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  // 사진의 가로÷세로. 한두 줄만 자른 납작한 사진 위아래가 비지 않게 칸을 사진에 맞춘다
  const [ratio, setRatio] = useState<number | null>(null);
  const openCrop = useContext(RecropCtx);
  // 문장 번역 (extract_v2 contexts[].translation) — 후보마다 붙어 오니 겹치지 않게 순서대로
  const translations = [
    ...new Set(capture.candidates.map((x) => x.context_translation).filter((x): x is string => !!x)),
  ];
  // 주소는 10분 동안만 열린다 → 자르기를 열 때 새로 받고, 못 받으면 [다시 시도]
  const [failed, setFailed] = useState(false);
  const path = capture.image_path;
  const load = useCallback(async () => {
    if (!path) return null;
    const url = await imageUrl(path);
    setUri(url);
    setFailed(!url);
    return url;
  }, [path]);
  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);
  useReconnected(() => failed && load());
  const recrop = async () => {
    const url = await load();
    if (url) openCrop?.(url);
  };
  const source = captureSourceLabel(capture);
  const now = useNow();
  return (
    <View style={{ gap: 8 }}>
      <Card tone="fill">
        {capture.image_path ? (
          uri ? (
            // 누르면 전체 화면 + 두 손가락 확대
            <Pressable onPress={() => setZoom(true)} accessibilityRole="imagebutton" accessibilityLabel={t.capture.source.zoom}>
              <Image
                source={{ uri }}
                style={[styles.image, ratio ? { aspectRatio: ratio } : { height: IMAGE_MAX_HEIGHT }]}
                contentFit="contain"
                onLoad={({ source: s }) => s.width > 0 && s.height > 0 && setRatio(s.width / s.height)}
                onError={() => { setUri(null); setFailed(true); }}
              />
            </Pressable>
          ) : failed ? (
            <View style={{ gap: 8 }}>
              <T v="sub">{t.errors.loadFailed}</T>
              <Button title={t.common.retry} kind="secondary" onPress={() => { setFailed(false); load(); }} />
            </View>
          ) : (
            <ActivityIndicator />
          )
        ) : (
          <T v="body" style={{ lineHeight: 22 }}>
            <Marked
              underline
              sentence={capture.raw_text ?? ''}
              expressions={
                highlight ??
                capture.candidates.filter((x) => x.state === 'saved' || (x.state === 'pending' && x.recommended)).map((x) => ({ expression: x.expression, within: x.context_sentence }))
              }
            />
          </T>
        )}
        {translations.length > 0 && (
          <T v="sub" style={{ color: c.sub }}>
            {joinTranslations(translations)}
          </T>
        )}
      </Card>
      <View style={styles.foot}>
        <T v="tiny" style={{ flexGrow: 1 }}>
          {source} · {relativeTime(capture.created_at, now)}
        </T>
        {uri && openCrop && (
          <Pressable onPress={recrop} accessibilityRole="button" hitSlop={10}>
            <T v="meta" style={{ color: c.text, textDecorationLine: 'underline' }}>
              {t.capture.source.recrop}
            </T>
          </Pressable>
        )}
      </View>
      {uri && <ZoomViewer uri={uri} visible={zoom} onClose={() => setZoom(false)} />}
    </View>
  );
}

const IMAGE_MAX_HEIGHT = 240;

const styles = StyleSheet.create({
  // 세로로 긴 사진은 높이에 맞춰 폭이 줄어든다 → 가운데
  image: { width: '100%', maxHeight: IMAGE_MAX_HEIGHT, alignSelf: 'center', borderRadius: 8 },
  // 큰 글씨에서 한 줄에 안 들어가면 링크가 다음 줄로 내려간다
  foot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
});
