// iOS 공유 시트 (F1 텍스트 · F2 스크린샷)
//   텍스트 1문장 ≤300자 → 바로 전송 → "보냈어요" → 자동 닫힘 → 원래 앱으로 돌아감
//   텍스트 2문장 이상이거나 300자 초과 → 1-3 문장 고르기(블록을 눌러 선택) → 보내기
//     · 기본 선택: 300자 이하면 전체, 넘으면 없음 · '직접 고치기' → 1-3b(선택한 문장을 넣은 편집창)
//   URL만 (선택 없이 Safari 공유 버튼) → 빈 입력창 + "공유할 문장을 붙여넣어 주세요"
//   이미지 → 축소(JPEG) → 바로 전송 (2-4 '문질러 선택' 없음, 크롭·마크업은 OS 2-2에서)
//   모양은 Figma 1-3b·1-4: 먹색, 가운데 로고, '취소'(회색), 아래 '보내기' 버튼, 완료는 검정 토스트 '보냈어요'
// 확장은 메모리 한도가 있어서 supabase-js 없이 fetch만 쓴다 (src/lib/capture-client.ts).
import { close, getSharedData, openHostApp, type SharedData } from 'expo-targets';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';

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
import { t } from '../../src/i18n';
import { joinSentences, needsSelection, splitSentences, stripSharedUrls } from '../../src/lib/sentences';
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
 * iOS 27에서 getSharedData()가 null일 때가 있음(확장 안에서 extensionContext를 못 찾음)
 */
function readShared(props: ShareProps): SharedData | null {
  const images = props.images?.length ? props.images : (props.files ?? []).filter((f) => IMAGE_FILE.test(f));
  if (props.text || props.url || images.length) return { text: props.text, url: props.url, webpageUrl: props.webpageUrl, images };
  return getSharedData();
}

/** 공유된 이미지 경로. 보통 images[0], 사진 앱이 파일 URL로만 넘기면 url */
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

/** 선택한 문장. 끝에 붙은 출처 링크는 떼고(Android와 같다), Safari 공유 버튼처럼 URL만 오면 빈 문자열 */
function initialText(d: SharedData | null): string {
  const raw = d?.text?.trim() ?? '';
  return raw === d?.url ? '' : stripSharedUrls(raw);
}

/** 키보드 높이. 확장의 창은 화면보다 작아서 KeyboardAvoidingView가 자리를 잘못 재므로 높이만큼 직접 띄운다 */
function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardWillHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

export default function ShareSheet(props: ShareProps) {
  const dark = useColorScheme() === 'dark';
  const c = dark ? palette.dark : palette.light;
  const keyboard = useKeyboardHeight();
  // 공유된 내용은 처음 렌더에서 한 번 읽고, 첫 화면(보내는 중 / 직접 고치기)도 여기서 정한다
  //   — effect 안에서 setState를 바로 부르지 않게 (react-hooks/set-state-in-effect)
  const [shared] = useState(() => {
    const d = readShared(props);
    const image = sharedImage(d);
    const initial = image ? '' : initialText(d);
    const over = charCount(initial) > TEXT_MAX_CHARS;
    const select = !!initial && needsSelection(initial, TEXT_MAX_CHARS);
    return { data: d, image, text: initial, over, select, sentences: select ? splitSentences(initial) : [] };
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

  /** value = 텍스트 또는 이미지 URI */
  const send = async (kind: 'text' | 'image', value: string) => {
    const stored = readToken();
    if (!stored) return setPhase({ kind: 'needs_app', message: captureErrorMessage('missing_capture_token') });
    setPhase({ kind: 'sending' });
    const auth = { kind: 'token' as const, token: stored.token };
    const id = clientId.current;
    const r =
      kind === 'image'
        ? await sendCaptureImage(auth, { uri: value, clientId: id })
        : await sendCaptureText(auth, { text: value, clientId: id });
    finish(r, kind, () => send(kind, value));
  };

  const sendText = (value: string, opts: { selection?: 'picked' | 'edited' } = {}) => {
    if (opts.selection) selectionEvent(charCount(value), opts.selection === 'edited');
    send('text', value);
  };

  useEffect(() => {
    const { data: d, image, text: initial, over } = shared;
    queueEvent('share_opened', {
      kind: image ? 'image' : 'text',
      chars: image ? null : charCount(initial),
      has_url: !!(d?.url || d?.webpageUrl),
    });

    if (image) send('image', image);
    else if (initial && over) queueEvent('share_over_limit', { chars: charCount(initial) });
    if (!image && initial && !shared.select) sendText(initial);
    // 처음 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancel = () => {
    if (phase.kind !== 'sent') queueEvent('share_cancelled', { phase: phase.kind, chars: charCount(text) });
    close();
  };

  const count = charCount(text);
  const over = count > TEXT_MAX_CHARS;
  const pickedCount = charCount(pickedText);
  const pickedOver = pickedCount > TEXT_MAX_CHARS;

  return (
    <View style={styles.backdrop}>
      <View style={[styles.sheet, { backgroundColor: c.bg, paddingBottom: 24 + keyboard }]}>
        <View style={styles.header}>
          <Pressable onPress={cancel} hitSlop={12} accessibilityRole="button" style={{ minWidth: 48 }}>
            <Text maxFontSizeMultiplier={1.3} style={[styles.headerButton, { color: c.sub }]}>
              {t.common.cancel}
            </Text>
          </Pressable>
          <View style={styles.logo}>
            <Text maxFontSizeMultiplier={1.3} style={[styles.logoText, { color: c.text }]}>
              PQRST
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
                  {/* 고른 문장에는 밑줄 (밑줄 = 내가 고른 것) */}
                  <Text
                    maxFontSizeMultiplier={1.3}
                    style={[
                      styles.blockText,
                      picked[i] ? { color: c.text, textDecorationLine: 'underline', textDecorationColor: c.pen } : { color: c.sub },
                    ]}
                  >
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
              <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.3} style={[styles.small, { color: c.sub, flex: 1 }]}>
                {t.share.pickTitle}
              </Text>
              <Text maxFontSizeMultiplier={1.3} style={[styles.counter, { color: c.text }]} accessibilityLiveRegion="polite">
                {t.share.ios.picked(pickedCount, TEXT_MAX_CHARS)}
              </Text>
            </View>
            <SendButton
              c={c}
              disabled={pickedOver || pickedCount === 0}
              onPress={() => sendText(pickedText, { selection: 'picked' })}
            />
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
                {t.common.editYourself}
              </Text>
            </Pressable>
          </View>
        )}

        {phase.kind === 'sending' && (
          <View style={styles.center}>
            <ActivityIndicator />
            <Text maxFontSizeMultiplier={1.3} style={[styles.body, { color: c.sub }]}>
              {t.share.ios.sending}
            </Text>
          </View>
        )}

        {phase.kind === 'sent' && (
          <View style={styles.center}>
            <View style={[styles.toast, { backgroundColor: c.inverse }]} accessibilityLiveRegion="polite">
              <Text maxFontSizeMultiplier={1.3} style={[styles.toastText, { color: c.inverseText }]}>
                {t.common.sent}
              </Text>
            </View>
            <Text maxFontSizeMultiplier={1.3} style={[styles.small, { color: c.sub }]}>
              {t.share.ios.sentSub}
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
              placeholder={t.share.ios.pasteTitle}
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
              <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.3} style={[styles.small, { color: c.sub, flex: 1 }]}>
                {t.share.ios.maxHint(TEXT_MAX_CHARS)}
              </Text>
              <Text
                maxFontSizeMultiplier={1.3}
                style={[styles.counter, { color: c.text }]}
                accessibilityLiveRegion="polite"
              >
                {over ? t.common.over(count - TEXT_MAX_CHARS) : ''}
                {count}/{TEXT_MAX_CHARS}
              </Text>
            </View>
            <SendButton
              c={c}
              disabled={over || count === 0}
              onPress={() => sendText(text, fromSelect ? { selection: 'edited' } : {})}
            />
          </View>
        )}

        {phase.kind === 'needs_app' && (
          <View style={styles.center}>
            <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.3} style={[styles.title, { color: c.text }]}>
              {phase.message}
            </Text>
            <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.3} style={[styles.body, { color: c.sub }]}>
              {t.share.ios.openAppHint}
            </Text>
            <Pressable
              style={[styles.button, { backgroundColor: c.inverse }]}
              // 앱이 열리면 확장은 스스로 닫힌다. 열리지 않는 iOS 버전도 있어서 안내 문구를 같이 둔다
              onPress={() => openHostApp('?from=share')}
            >
              <Text maxFontSizeMultiplier={1.3} style={[styles.buttonText, { color: c.inverseText }]}>
                {t.share.ios.openApp}
              </Text>
            </Pressable>
          </View>
        )}

        {phase.kind === 'error' && (
          <View style={styles.center}>
            <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.3} style={[styles.title, { color: c.text }]}>
              {phase.message}
            </Text>
            <Pressable style={[styles.button, { backgroundColor: c.inverse }]} onPress={phase.retry}>
              <Text maxFontSizeMultiplier={1.3} style={[styles.buttonText, { color: c.inverseText }]}>
                {t.common.resend}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

function SendButton({ c, disabled, onPress }: { c: SheetColors; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={[styles.button, { backgroundColor: disabled ? c.fill : c.inverse }]}
    >
      <Text maxFontSizeMultiplier={1.3} style={[styles.buttonText, { color: disabled ? c.hint : c.inverseText }]}>
        {t.common.send}
      </Text>
    </Pressable>
  );
}

// 색은 앱과 같은 팔레트 (src/components/palette.ts) — 시트 바탕은 sheet, 입력창 바탕은 fill2
const toSheet = (p: Colors) => ({
  bg: p.sheet,
  pen: p.pen,
  text: p.text,
  sub: p.sub,
  hint: p.hint,
  border: p.line,
  fill: p.fill2,
  inverse: p.inverse,
  inverseText: p.inverseText,
});
type SheetColors = ReturnType<typeof toSheet>;
const palette = { light: toSheet(LIGHT), dark: toSheet(DARK) };

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { minHeight: 320, maxHeight: '100%', borderTopLeftRadius: 12, borderTopRightRadius: 12 },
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
  editor: { flexShrink: 1, paddingHorizontal: 20, gap: 12 },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // 키보드가 열려 자리가 모자라면 입력창이 줄어든다 ([보내기]가 가려지지 않게)
  input: {
    height: 200,
    minHeight: 80,
    flexShrink: 1,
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
