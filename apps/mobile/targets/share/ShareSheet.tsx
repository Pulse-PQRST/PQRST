// iOS 공유 시트 (F1 텍스트 · F2 스크린샷) — plan.md §2
//   텍스트 1문장 ≤300자 → 바로 전송 → "보냈어요" → 자동 닫힘 → 원래 앱으로 돌아감
//   텍스트 2문장 이상이거나 300자 초과 → 1-3 문장 고르기(블록을 눌러 선택, §12-I ①) → 보내기
//     · 기본 선택: 300자 이하면 전체, 넘으면 없음 · '직접 고치기' → 1-3b(선택한 문장을 넣은 편집창)
//   URL만 (선택 없이 Safari 공유 버튼) → 빈 입력창 + "공유할 문장을 붙여넣어 주세요"
//   이미지 → 축소(JPEG) → 바로 전송 (2-4 '문질러 선택' 없음, 크롭·마크업은 OS 2-2에서)
//   모양은 Figma 1-3b·1-4: 흑백, 가운데 로고, '취소'(회색), 아래 '보내기' 버튼, 완료는 검정 토스트 '보냈어요'
// 확장은 메모리 한도가 있어서 supabase-js 없이 fetch만 쓴다 (src/lib/capture-client.ts).
import { close, getSharedData, openHostApp, type SharedData } from 'expo-targets';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';

import {
  captureErrorMessage,
  charCount,
  newClientId,
  sendCaptureImage,
  sendCaptureText,
  TEXT_MAX_CHARS,
  type CaptureResult,
} from '../../src/lib/capture-client';
import { type Colors, DARK, LIGHT } from '../../src/components/palette';
import { joinSentences, needsSelection, splitSentences } from '../../src/lib/sentences';
import { queueEvent, readToken } from '../../src/lib/share-store';

type Phase =
  | { kind: 'select' }
  | { kind: 'sending' }
  | { kind: 'sent' }
  | { kind: 'edit'; reason: 'over_limit' | 'no_text' }
  | { kind: 'needs_app'; message: string }
  | { kind: 'error'; message: string; retry: () => void };

const AUTO_CLOSE_MS = 900;

/** 확장 뷰 컨트롤러(expo-targets 템플릿)가 initialProperties로 넘기는 공유 데이터 */
type ShareProps = SharedData & { files?: string[] };

const IMAGE_FILE = /\.(jpe?g|png|heic|heif|webp|gif|tiff?)$/i;

/**
 * 공유 데이터: 뷰 컨트롤러가 넘긴 props가 먼저, 없으면 getSharedData().
 * 12/14 iOS 27 시뮬레이터에서 getSharedData()가 null(확장 안에서 extensionContext를 못 찾음) → 사진 공유가 글 입력으로 빠졌음
 */
function readShared(props: ShareProps): SharedData | null {
  const images = props.images?.length ? props.images : (props.files ?? []).filter((f) => IMAGE_FILE.test(f));
  if (props.text || props.url || images.length) return { text: props.text, url: props.url, webpageUrl: props.webpageUrl, images };
  return getSharedData();
}

/** 공유된 이미지 경로. 보통 images[0], 사진 앱이 파일 URL로만 넘기면 url (12/14 시뮬레이터에서 사진 공유가 글 입력으로 빠짐) */
function sharedImage(d: SharedData | null): string | undefined {
  if (d?.images?.[0]) return d.images[0];
  if (d?.url && d.url.startsWith('file:') && IMAGE_FILE.test(d.url)) return d.url;
  return undefined;
}

/** 개발 빌드에서만: 받은 공유 데이터 모양(값은 앞부분만) — 확장 로그는 Metro에 안 보여서 화면에 */
function describeShared(d: SharedData | null): string {
  if (!d) return 'getSharedData() = null';
  return Object.entries(d)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.length}] ${String(v[0] ?? '').slice(0, 60)}` : String(v).slice(0, 60)}`)
    .join('\n');
}

/** 선택한 문장. Safari 공유 버튼처럼 URL만 오면 빈 문자열 */
function initialText(d: SharedData | null): string {
  const t = d?.text?.trim() ?? '';
  if (!t || /^https?:\/\/\S+$/i.test(t) || t === d?.url) return '';
  return t;
}

export default function ShareSheet(props: ShareProps) {
  const dark = useColorScheme() === 'dark';
  const c = dark ? palette.dark : palette.light;
  // 공유된 내용은 처음 렌더에서 한 번 읽고, 첫 화면(보내는 중 / 직접 고치기)도 여기서 정한다
  //   — effect 안에서 setState를 바로 부르지 않게 (react-hooks/set-state-in-effect)
  const [shared] = useState(() => {
    const d = readShared(props);
    const image = sharedImage(d);
    const t = image ? '' : initialText(d);
    const over = charCount(t) > TEXT_MAX_CHARS;
    const select = !!t && needsSelection(t, TEXT_MAX_CHARS);
    return { data: d, image, text: t, over, select, sentences: select ? splitSentences(t) : [] };
  });
  const clientId = useRef(newClientId());
  const [text, setText] = useState('');
  // 1-3: 기본 선택은 300자 이하면 전체, 넘으면 없음
  const [picked, setPicked] = useState<boolean[]>(() => shared.sentences.map(() => !shared.over));
  const [fromSelect, setFromSelect] = useState(false);
  const [phase, setPhase] = useState<Phase>(() => {
    if (shared.image) return { kind: 'sending' };
    if (!shared.text) return { kind: 'edit', reason: 'no_text' };
    if (shared.select) return { kind: 'select' };
    return { kind: 'sending' };
  });
  const pickedText = joinSentences(shared.sentences.filter((_, i) => picked[i]));
  const selectionEvent = (chars: number, edited: boolean) =>
    queueEvent('share_selection', {
      sentences_total: shared.sentences.length,
      sentences_selected: picked.filter(Boolean).length,
      chars,
      edited,
    });

  const finish = (result: CaptureResult, kind: 'text' | 'image', resend: () => void) => {
    if (result.ok) {
      setPhase({ kind: 'sent' });
      setTimeout(() => close(), AUTO_CLOSE_MS);
      return;
    }
    queueEvent('share_failed', { kind, code: result.code, status: result.status });
    if (['onboarding_required', 'invalid_capture_token', 'missing_capture_token'].includes(result.code)) {
      setPhase({ kind: 'needs_app', message: captureErrorMessage(result.code) });
    } else {
      setPhase({ kind: 'error', message: captureErrorMessage(result.code), retry: resend });
    }
  };

  const sendText = async (value: string, opts: { selection?: 'picked' | 'edited' } = {}) => {
    if (opts.selection) selectionEvent(charCount(value), opts.selection === 'edited');
    const stored = readToken();
    if (!stored) return setPhase({ kind: 'needs_app', message: captureErrorMessage('missing_capture_token') });
    setPhase({ kind: 'sending' });
    const r = await sendCaptureText(
      { kind: 'token', token: stored.token },
      { text: value, clientId: clientId.current },
    );
    finish(r, 'text', () => sendText(value));
  };

  const sendImage = async (uri: string) => {
    const stored = readToken();
    if (!stored) return setPhase({ kind: 'needs_app', message: captureErrorMessage('missing_capture_token') });
    setPhase({ kind: 'sending' });
    const r = await sendCaptureImage({ kind: 'token', token: stored.token }, { uri, clientId: clientId.current });
    finish(r, 'image', () => sendImage(uri));
  };

  useEffect(() => {
    const { data: d, image, text: t, over } = shared;
    queueEvent('share_opened', {
      kind: image ? 'image' : 'text',
      chars: image ? null : charCount(t),
      has_url: !!(d?.url || d?.webpageUrl),
    });

    if (image) sendImage(image);
    else if (t && over) queueEvent('share_over_limit', { chars: charCount(t) });
    if (!image && t && !shared.select) sendText(t);
    // 처음 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancel = () => {
    queueEvent('share_cancelled', { phase: phase.kind, chars: charCount(text) });
    close();
  };

  const count = charCount(text);
  const over = count > TEXT_MAX_CHARS;
  const pickedCount = charCount(pickedText);
  const pickedOver = pickedCount > TEXT_MAX_CHARS;

  return (
    <View style={[styles.backdrop]}>
      <View style={[styles.sheet, { backgroundColor: c.bg }]}>
        <View style={styles.header}>
          <Pressable onPress={cancel} hitSlop={12} accessibilityRole="button" style={{ minWidth: 48 }}>
            <Text maxFontSizeMultiplier={1.3} style={[styles.headerButton, { color: c.sub }]}>
              취소
            </Text>
          </Pressable>
          <View style={styles.logo}>
            <Text maxFontSizeMultiplier={1.3} style={[styles.logoText, { color: c.text }]}>
              jupjup
            </Text>
          </View>
          <View style={{ width: 48 }} />
        </View>

        {phase.kind === 'select' && (
          <View style={styles.editor}>
            <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 8 }}>
              {shared.sentences.map((sentence, i) => (
                <Pressable
                  key={i}
                  onPress={() => setPicked((p) => p.map((x, k) => (k === i ? !x : x)))}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: picked[i] }}
                  style={[
                    styles.block,
                    { borderColor: picked[i] ? c.inverse : c.border, borderWidth: picked[i] ? 2 : 1 },
                  ]}
                >
                  <Text maxFontSizeMultiplier={1.3} style={[styles.blockText, { color: c.text }]}>
                    {sentence}
                  </Text>
                  <View
                    style={[
                      styles.check,
                      { borderColor: picked[i] ? c.inverse : c.hint, backgroundColor: picked[i] ? c.inverse : 'transparent' },
                    ]}
                  >
                    {picked[i] && (
                      <Text maxFontSizeMultiplier={1.3} style={{ color: c.inverseText, fontSize: 12, fontWeight: '700' }}>
                        ✓
                      </Text>
                    )}
                  </View>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.counterRow}>
              <Text maxFontSizeMultiplier={1.3} style={[styles.small, { color: c.sub, flex: 1 }]}>
                저장할 문장을 골라 주세요
              </Text>
              <Text maxFontSizeMultiplier={1.3} style={[styles.counter, { color: c.text }]} accessibilityLiveRegion="polite">
                선택 {pickedCount}자 / {TEXT_MAX_CHARS}
              </Text>
            </View>
            <Pressable
              onPress={() => sendText(pickedText, { selection: 'picked' })}
              disabled={pickedOver || pickedCount === 0}
              accessibilityRole="button"
              accessibilityState={{ disabled: pickedOver || pickedCount === 0 }}
              style={[styles.button, { backgroundColor: pickedOver || pickedCount === 0 ? c.fill : c.inverse }]}
            >
              <Text
                maxFontSizeMultiplier={1.3}
                style={[styles.buttonText, { color: pickedOver || pickedCount === 0 ? c.hint : c.inverseText }]}
              >
                보내기
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setText(pickedText || shared.text);
                setFromSelect(true);
                setPhase({ kind: 'edit', reason: 'over_limit' });
              }}
              accessibilityRole="button"
              style={styles.linkButton}
            >
              <Text maxFontSizeMultiplier={1.3} style={[styles.headerButton, { color: c.sub }]}>
                직접 고치기
              </Text>
            </Pressable>
          </View>
        )}

        {phase.kind === 'sending' && (
          <View style={styles.center}>
            <ActivityIndicator />
            <Text maxFontSizeMultiplier={1.3} style={[styles.body, { color: c.sub }]}>
              보내는 중…
            </Text>
          </View>
        )}

        {phase.kind === 'sent' && (
          <View style={styles.center}>
            <View style={[styles.toast, { backgroundColor: c.inverse }]} accessibilityLiveRegion="polite">
              <Text maxFontSizeMultiplier={1.3} style={[styles.toastText, { color: c.inverseText }]}>
                보냈어요
              </Text>
            </View>
            <Text maxFontSizeMultiplier={1.3} style={[styles.small, { color: c.sub }]}>
              분석이 끝나면 앱에서 볼 수 있어요
            </Text>
          </View>
        )}

        {phase.kind === 'edit' && (
          <View style={styles.editor}>
            <TextInput
              maxFontSizeMultiplier={1.3}
              multiline
              autoFocus
              value={text}
              onChangeText={setText}
              placeholder="공유할 문장을 붙여넣거나 입력해 주세요"
              placeholderTextColor={c.hint}
              style={[styles.input, { color: c.text, borderColor: c.border }]}
              textAlignVertical="top"
            />
            {__DEV__ && phase.reason === 'no_text' && (
              <Text style={[styles.small, { color: c.hint }]} selectable>
                {describeShared(shared.data)}
              </Text>
            )}
            <View style={styles.counterRow}>
              <Text maxFontSizeMultiplier={1.3} style={[styles.small, { color: c.sub, flex: 1 }]}>
                {TEXT_MAX_CHARS}자 이하로 줄여주세요 (1~2문장)
              </Text>
              <Text
                maxFontSizeMultiplier={1.3}
                style={[styles.counter, { color: c.text }]}
                accessibilityLiveRegion="polite"
              >
                {over ? `+${count - TEXT_MAX_CHARS} 초과 · ` : ''}
                {count}/{TEXT_MAX_CHARS}
              </Text>
            </View>
            <Pressable
              onPress={() => sendText(text, fromSelect ? { selection: 'edited' } : {})}
              disabled={over || count === 0}
              accessibilityRole="button"
              accessibilityState={{ disabled: over || count === 0 }}
              style={[styles.button, { backgroundColor: over || count === 0 ? c.fill : c.inverse }]}
            >
              <Text
                maxFontSizeMultiplier={1.3}
                style={[styles.buttonText, { color: over || count === 0 ? c.hint : c.inverseText }]}
              >
                보내기
              </Text>
            </Pressable>
          </View>
        )}

        {phase.kind === 'needs_app' && (
          <View style={styles.center}>
            <Text maxFontSizeMultiplier={1.3} style={[styles.title, { color: c.text }]}>
              {phase.message}
            </Text>
            <Text maxFontSizeMultiplier={1.3} style={[styles.body, { color: c.sub }]}>
              앱이 열리지 않으면 홈 화면에서 jupjup을 직접 열어 주세요.
            </Text>
            <Pressable
              style={[styles.button, { backgroundColor: c.inverse }]}
              // 앱이 열리면 확장은 스스로 닫힌다. 열리지 않는 iOS 버전도 있어서 안내 문구를 같이 둔다
              onPress={() => openHostApp('?from=share')}
            >
              <Text maxFontSizeMultiplier={1.3} style={[styles.buttonText, { color: c.inverseText }]}>
                앱 열기
              </Text>
            </Pressable>
          </View>
        )}

        {phase.kind === 'error' && (
          <View style={styles.center}>
            <Text maxFontSizeMultiplier={1.3} style={[styles.title, { color: c.text }]}>
              {phase.message}
            </Text>
            <Pressable style={[styles.button, { backgroundColor: c.inverse }]} onPress={phase.retry}>
              <Text maxFontSizeMultiplier={1.3} style={[styles.buttonText, { color: c.inverseText }]}>
                다시 보내기
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

// 색은 앱과 같은 팔레트 (src/components/palette.ts) — 시트 바탕은 sheet, 입력창 바탕은 fill2
const toSheet = (p: Colors) => ({
  bg: p.sheet,
  text: p.text,
  sub: p.sub,
  hint: p.hint,
  border: p.line,
  fill: p.fill2,
  inverse: p.inverse,
  inverseText: p.inverseText,
});
const palette = { light: toSheet(LIGHT), dark: toSheet(DARK) };

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { minHeight: 320, borderTopLeftRadius: 12, borderTopRightRadius: 12, paddingBottom: 24 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  headerButton: { fontSize: 15 },
  logo: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  logoText: { fontSize: 18, fontWeight: '700' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24, flex: 1 },
  toast: { minHeight: 49, borderRadius: 12, paddingHorizontal: 24, justifyContent: 'center' },
  toastText: { fontSize: 14, fontWeight: '700' },
  small: { fontSize: 12 },
  title: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  body: { fontSize: 15, textAlign: 'center' },
  editor: { paddingHorizontal: 20, gap: 12 },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    minHeight: 160,
    maxHeight: 280,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    fontSize: 14,
  },
  counter: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  button: { height: 52, paddingHorizontal: 20, borderRadius: 12, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  buttonText: { fontSize: 15, fontWeight: '700' },
  block: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  blockText: { flex: 1, fontSize: 14, lineHeight: 20 },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  linkButton: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
});
