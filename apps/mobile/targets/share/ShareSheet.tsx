// iOS 공유 시트 (F1 텍스트 · F2 스크린샷)
//   텍스트 1문장 ≤300자 → 바로 전송 → "보냈어요" → 자동 닫힘 → 원래 앱으로 돌아감
//   텍스트 2문장 이상이거나 300자 초과 → 1-3 문장 고르기(블록을 눌러 선택) → 보내기
//     · 기본 선택: 300자 이하면 전체, 넘으면 없음 · '직접 고치기' → 1-3b(선택한 문장을 넣은 편집창)
//   URL만 (선택 없이 Safari 공유 버튼) → 빈 입력창 + "공유할 문장을 붙여넣어 주세요"
//   이미지 → 축소(JPEG) → 바로 전송 (2-4 '문질러 선택' 없음, 크롭·마크업은 OS 2-2에서)
//   모양은 Figma 1-3b·1-4: 먹색, 가운데 로고, '취소'(회색), 아래 '보내기' 버튼, 완료는 검정 토스트 '보냈어요'
// 확장은 메모리 한도가 있어서 supabase-js 없이 fetch만 쓴다 (src/lib/capture-client.ts).
import { close, getSharedData, openHostApp, type SharedData } from 'expo-targets';
import { createContext, use, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  DynamicColorIOS,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  type TextProps,
  View,
} from 'react-native';

import { a11yCheckbox } from '../../src/lib/a11y';
import { captureErrorMessage, resendUseless, sendCaptureImage, sendCaptureText, type CaptureResult } from '../../src/lib/capture-client';
import { newClientId } from '../../src/lib/id';

import { DARK, LIGHT } from '../../src/components/palette';
import { t } from '../../src/i18n';
import { stripSharedUrls } from '../../src/lib/sentences';
import { queueEvent, readToken, writeToken } from '../../src/lib/share-store';
import { planShareText, selectionProps } from '../../src/lib/share-text';
import { charCount, TEXT_MAX_CHARS } from '../../src/lib/text-limit';
import { useSentencePick } from '../../src/lib/use-sentence-pick';

type Phase =
  | { kind: 'select' }
  | { kind: 'sending' }
  | { kind: 'sent' }
  | { kind: 'edit'; reason: 'over_limit' | 'no_text' }
  | { kind: 'needs_app'; message: string }
  /** retry가 없으면 다시 보내도 안 되는 것 */
  | { kind: 'error'; message: string; retry?: () => void };

const AUTO_CLOSE_MS = 900;

/** 확장 뷰 컨트롤러(expo-targets 템플릿)가 initialProperties로 넘기는 공유 데이터 */
type ShareProps = SharedData & { files?: string[]; fontScale?: number };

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

/** 글자는 1.3배까지만 키운다 (시트가 작아서) */
const MAX_SCALE = 1.3;
const ScaleCtx = createContext(1);

/** 글자 크기 설정을 따르는 Text. 확장 안에서는 RN의 글자 배율이 0이라(UIApplication이 없음) 모든 글자가 12pt로 나온다.
 *  그래서 RN 배율은 끄고, 확장이 넘겨주는 fontScale로 직접 키운다 */
function Text({ style, ...props }: TextProps) {
  const scale = use(ScaleCtx);
  const { fontSize = 14, lineHeight } = StyleSheet.flatten(style) ?? {};
  return (
    <RNText
      allowFontScaling={false}
      {...props}
      style={[style, { fontSize: fontSize * scale }, lineHeight ? { lineHeight: lineHeight * scale } : null]}
    />
  );
}

export default function ShareSheet(props: ShareProps) {
  return (
    <ScaleCtx value={Math.min(props.fontScale ?? 1, MAX_SCALE)}>
      <Sheet {...props} />
    </ScaleCtx>
  );
}

function Sheet(props: ShareProps) {
  const scale = use(ScaleCtx);
  // 공유된 내용은 처음 렌더에서 한 번 읽고, 첫 화면(보내는 중 / 직접 고치기)도 여기서 정한다
  //   — effect 안에서 setState를 바로 부르지 않게 (react-hooks/set-state-in-effect)
  const [shared] = useState(() => {
    const d = readShared(props);
    const image = sharedImage(d);
    return { data: d, image, ...planShareText(image ? '' : initialText(d)) };
  });
  const clientId = useRef(newClientId());
  const [text, setText] = useState('');
  const pick = useSentencePick(shared);
  const [fromSelect, setFromSelect] = useState(false);
  const [phase, setPhase] = useState<Phase>(() => {
    if (shared.image) return { kind: 'sending' };
    if (!shared.text) return { kind: 'edit', reason: 'no_text' };
    if (shared.select) return { kind: 'select' };
    return { kind: 'sending' };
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
      setPhase({ kind: 'error', message: captureErrorMessage(result.code), retry: resendUseless(result.code) ? undefined : resend });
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
    // 서버가 받지 않는 토큰이 남아 있으면 앱은 새로 받지 않는다. 지워야 앱을 열었을 때 다시 공유할 수 있다
    if (!r.ok && r.code === 'invalid_capture_token' && readToken()?.token === stored.token) writeToken(null);
    finish(r, kind, () => send(kind, value));
  };

  const sendText = (value: string, opts: { selection?: 'picked' | 'edited' } = {}) => {
    if (opts.selection) queueEvent('share_selection', selectionProps(pick.picked, charCount(value), opts.selection === 'edited'));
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

  return (
    <View style={styles.backdrop}>
      <View style={[styles.sheet, { backgroundColor: c.bg }, phase.kind === 'edit' && styles.sheetFull]}>
        <View style={styles.header}>
          <Pressable onPress={cancel} hitSlop={12} accessibilityRole="button" style={{ minWidth: 48 }}>
            <Text style={[styles.headerButton, { color: c.sub }]}>
              {phase.kind === 'sent' || (phase.kind === 'error' && !phase.retry) ? t.common.close : t.common.cancel}
            </Text>
          </Pressable>
          <View style={styles.logo}>
            <Text style={[styles.logoText, { color: c.text }]}>
              Pullin’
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
                  onPress={() => pick.toggle(i)}
                  {...a11yCheckbox(pick.picked[i])}
                  style={[
                    styles.block,
                    { borderColor: pick.picked[i] ? c.inverse : c.border, borderWidth: pick.picked[i] ? 2 : 1 },
                  ]}
                >
                  {/* 고른 문장에는 밑줄 (밑줄 = 내가 고른 것) */}
                  <Text
                    style={[
                      styles.blockText,
                      pick.picked[i] ? { color: c.text, textDecorationLine: 'underline', textDecorationColor: c.pen } : { color: c.sub },
                    ]}
                  >
                    {sentence}
                  </Text>
                  <View
                    style={[
                      styles.check,
                      { borderColor: pick.picked[i] ? c.inverse : c.hint, backgroundColor: pick.picked[i] ? c.inverse : 'transparent' },
                    ]}
                  >
                    {pick.picked[i] && (
                      <Text style={{ color: c.inverseText, fontSize: 12, fontWeight: '700' }}>
                        ✓
                      </Text>
                    )}
                  </View>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.counterRow}>
              <Text lineBreakStrategyIOS="hangul-word" style={[styles.small, { color: c.sub, flex: 1 }]}>
                {t.share.pickTitle}
              </Text>
              <Text style={[styles.counter, { color: c.text }]} accessibilityLiveRegion="polite">
                {pick.over ? t.common.over(pick.count - TEXT_MAX_CHARS) : ''}
                {t.share.ios.picked(pick.count, TEXT_MAX_CHARS)}
              </Text>
            </View>
            <SendButton
              disabled={pick.over || pick.count === 0}
              onPress={() => sendText(pick.text, { selection: 'picked' })}
            />
            <Pressable
              onPress={() => {
                setText(pick.text || shared.text);
                setFromSelect(true);
                setPhase({ kind: 'edit', reason: 'over_limit' });
              }}
              accessibilityRole="button"
              style={styles.linkButton}
            >
              <Text style={[styles.headerButton, { color: c.sub }]}>
                {t.common.editYourself}
              </Text>
            </Pressable>
          </View>
        )}

        {phase.kind === 'sending' && (
          <View style={styles.center}>
            <ActivityIndicator />
            <Text style={[styles.body, { color: c.sub }]}>
              {t.share.ios.sending}
            </Text>
          </View>
        )}

        {phase.kind === 'sent' && (
          <View style={styles.center}>
            <View style={[styles.toast, { backgroundColor: c.inverse }]} accessibilityLiveRegion="polite">
              <Text style={[styles.toastText, { color: c.inverseText }]}>
                {t.common.sent}
              </Text>
            </View>
            <Text style={[styles.small, { color: c.sub }]}>
              {t.share.ios.sentSub}
            </Text>
          </View>
        )}

        {phase.kind === 'edit' && (
          <View style={styles.editor}>
            <TextInput
              multiline
              autoFocus
              value={text}
              onChangeText={setText}
              placeholder={t.share.ios.pasteTitle}
              accessibilityLabel={text ? t.share.ios.pasteTitle : undefined} // 비어 있을 때는 placeholder가 읽힌다
              placeholderTextColor={c.hint}
              allowFontScaling={false}
              style={[styles.input, { color: c.text, borderColor: c.border, fontSize: 14 * scale }]}
              textAlignVertical="top"
            />
            {__DEV__ && phase.reason === 'no_text' && (
              <Text style={[styles.small, { color: c.hint }]} selectable>
                {describeShared(shared.data)}
              </Text>
            )}
            <View style={styles.counterRow}>
              <Text lineBreakStrategyIOS="hangul-word" style={[styles.small, { color: c.sub, flex: 1 }]}>
                {t.share.ios.maxHint(TEXT_MAX_CHARS)}
              </Text>
              <Text
                style={[styles.counter, { color: c.text }]}
                accessibilityLiveRegion="polite"
              >
                {over ? t.common.over(count - TEXT_MAX_CHARS) : ''}
                {count}/{TEXT_MAX_CHARS}
              </Text>
            </View>
            <SendButton
              disabled={over || count === 0}
              onPress={() => sendText(text, fromSelect ? { selection: 'edited' } : {})}
            />
          </View>
        )}

        {phase.kind === 'needs_app' && (
          <View style={styles.center}>
            <Text lineBreakStrategyIOS="hangul-word" style={[styles.title, { color: c.text }]}>
              {phase.message}
            </Text>
            <Text lineBreakStrategyIOS="hangul-word" style={[styles.body, { color: c.sub }]}>
              {t.share.ios.openAppHint}
            </Text>
            <Pressable
              style={[styles.button, { backgroundColor: c.inverse }]}
              // 앱이 열리면 확장은 스스로 닫힌다. 열리지 않는 iOS 버전도 있어서 안내 문구를 같이 둔다
              onPress={() => openHostApp('?from=share')}
              accessibilityRole="button"
            >
              <Text style={[styles.buttonText, { color: c.inverseText }]}>
                {t.share.ios.openApp}
              </Text>
            </Pressable>
          </View>
        )}

        {phase.kind === 'error' && (
          <View style={styles.center}>
            <Text lineBreakStrategyIOS="hangul-word" style={[styles.title, { color: c.text }]}>
              {phase.message}
            </Text>
            {phase.retry && (
              <Pressable style={[styles.button, { backgroundColor: c.inverse }]} onPress={phase.retry} accessibilityRole="button">
                <Text style={[styles.buttonText, { color: c.inverseText }]}>
                  {t.common.resend}
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

function SendButton({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={[styles.button, { backgroundColor: disabled ? c.fill : c.inverse }]}
    >
      <Text style={[styles.buttonText, { color: disabled ? c.hint : c.inverseText }]}>
        {t.common.send}
      </Text>
    </Pressable>
  );
}

// 색은 앱과 같은 팔레트 (src/components/palette.ts) — 시트 바탕은 sheet, 입력창 바탕은 fill2
//   밝은 색·어두운 색은 iOS가 고른다. useColorScheme은 iOS가 확장 프로세스를 다시 쓸 때 예전 모드를 돌려준다
const color = (key: keyof typeof LIGHT) => DynamicColorIOS({ light: LIGHT[key], dark: DARK[key] });
const c = {
  bg: color('sheet'),
  pen: color('pen'),
  text: color('text'),
  sub: color('sub'),
  hint: color('hint'),
  border: color('line'),
  fill: color('fill2'),
  inverse: color('inverse'),
  inverseText: color('inverseText'),
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { minHeight: 320, maxHeight: '100%', paddingBottom: 24, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  // 키보드가 뜨는 화면. 위까지 채워서 입력창과 [보내기]를 키보드 위에 둔다
  //   확장 안에서는 RN이 키보드 높이를 늘 0으로 알려 줘서(RCTKeyWindow가 nil) 높이만큼 띄울 수 없다
  sheetFull: { flex: 1 },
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
  center: { alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 20, paddingVertical: 24, flex: 1 },
  toast: { minHeight: 49, borderRadius: 12, paddingHorizontal: 24, justifyContent: 'center' },
  toastText: { fontSize: 14, fontWeight: '700' },
  small: { fontSize: 12 },
  title: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  body: { fontSize: 15, textAlign: 'center' },
  editor: { flexShrink: 1, paddingHorizontal: 20, gap: 12 },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    height: 200,
    minHeight: 80,
    flexShrink: 1,
    maxHeight: 280,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
  },
  counter: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  button: { height: 52, paddingHorizontal: 20, borderRadius: 12, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  buttonText: { fontSize: 15, fontWeight: '700' },
  block: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  blockText: { flex: 1, fontSize: 14, lineHeight: 20 },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  linkButton: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
});
