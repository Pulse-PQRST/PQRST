// iOS 공유 시트 (F1 텍스트 · F2 스크린샷) — plan.md §2
//   텍스트 ≤300자 → 바로 전송 → "보냈어요" → 자동 닫힘 → 원래 앱으로 돌아감
//   텍스트 >300자 → 시트에서 직접 줄이기(1-3b) → 보내기
//   URL만 (선택 없이 Safari 공유 버튼) → 빈 입력창 + "공유할 문장을 붙여넣어 주세요"
//   이미지 → 축소(JPEG) → 바로 전송 (2-4 '문질러 선택' 없음, 크롭·마크업은 OS 2-2에서)
//   모양은 Figma 1-3b·1-4: 흑백, 가운데 로고, '취소'(회색), 아래 '보내기' 버튼, 완료는 검정 토스트 '보냈어요'
// 확장은 메모리 한도가 있어서 supabase-js 없이 fetch만 쓴다 (src/lib/capture-client.ts).
import { close, getSharedData, openHostApp, type SharedData } from 'expo-targets';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';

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
import { queueEvent, readToken } from '../../src/lib/share-store';

type Phase =
  | { kind: 'sending' }
  | { kind: 'sent' }
  | { kind: 'edit'; reason: 'over_limit' | 'no_text' }
  | { kind: 'needs_app'; message: string }
  | { kind: 'error'; message: string; retry: () => void };

const AUTO_CLOSE_MS = 900;

/** 선택한 문장. Safari 공유 버튼처럼 URL만 오면 빈 문자열 */
function initialText(d: SharedData | null): string {
  const t = d?.text?.trim() ?? '';
  if (!t || /^https?:\/\/\S+$/i.test(t) || t === d?.url) return '';
  return t;
}

export default function ShareSheet() {
  const dark = useColorScheme() === 'dark';
  const c = dark ? palette.dark : palette.light;
  // 공유된 내용은 처음 렌더에서 한 번 읽고, 첫 화면(보내는 중 / 직접 고치기)도 여기서 정한다
  //   — effect 안에서 setState를 바로 부르지 않게 (react-hooks/set-state-in-effect)
  const [shared] = useState(() => {
    const d = getSharedData();
    const t = initialText(d);
    return { data: d, image: d?.images?.[0], text: t, over: charCount(t) > TEXT_MAX_CHARS };
  });
  const clientId = useRef(newClientId());
  const [text, setText] = useState(() => (!shared.image && shared.over ? shared.text : ''));
  const [phase, setPhase] = useState<Phase>(() => {
    if (shared.image) return { kind: 'sending' };
    if (!shared.text) return { kind: 'edit', reason: 'no_text' };
    if (shared.over) return { kind: 'edit', reason: 'over_limit' };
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
      setPhase({ kind: 'error', message: captureErrorMessage(result.code), retry: resend });
    }
  };

  const sendText = async (value: string) => {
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
    else if (t) sendText(t);
    // 처음 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancel = () => {
    queueEvent('share_cancelled', { phase: phase.kind, chars: charCount(text) });
    close();
  };

  const count = charCount(text);
  const over = count > TEXT_MAX_CHARS;

  return (
    <View style={[styles.backdrop]}>
      <View style={[styles.sheet, { backgroundColor: c.bg }]}>
        <View style={styles.header}>
          <Pressable onPress={cancel} hitSlop={12} accessibilityRole="button" style={{ minWidth: 48 }}>
            <Text allowFontScaling={false} style={[styles.headerButton, { color: c.sub }]}>
              취소
            </Text>
          </Pressable>
          <View style={styles.logo}>
            <Text allowFontScaling={false} style={[styles.logoText, { color: c.text }]}>
              jupjup
            </Text>
            <Text allowFontScaling={false} style={[styles.logoSub, { color: c.hint }]}>
              가칭
            </Text>
          </View>
          <View style={{ width: 48 }} />
        </View>

        {phase.kind === 'sending' && (
          <View style={styles.center}>
            <ActivityIndicator />
            <Text allowFontScaling={false} style={[styles.body, { color: c.sub }]}>
              보내는 중…
            </Text>
          </View>
        )}

        {phase.kind === 'sent' && (
          <View style={styles.center}>
            <View style={[styles.toast, { backgroundColor: c.inverse }]} accessibilityLiveRegion="polite">
              <Text allowFontScaling={false} style={[styles.toastText, { color: c.inverseText }]}>
                보냈어요
              </Text>
            </View>
            <Text allowFontScaling={false} style={[styles.small, { color: c.sub }]}>
              분석이 끝나면 앱에서 볼 수 있어요
            </Text>
          </View>
        )}

        {phase.kind === 'edit' && (
          <View style={styles.editor}>
            <TextInput
              allowFontScaling={false}
              multiline
              autoFocus
              value={text}
              onChangeText={setText}
              placeholder="공유할 문장을 붙여넣거나 입력해 주세요"
              placeholderTextColor={c.hint}
              style={[styles.input, { color: c.text, borderColor: c.border }]}
              textAlignVertical="top"
            />
            <View style={styles.counterRow}>
              <Text allowFontScaling={false} style={[styles.small, { color: c.sub, flex: 1 }]}>
                {TEXT_MAX_CHARS}자 이하로 줄여주세요 (1~2문장)
              </Text>
              <Text
                allowFontScaling={false}
                style={[styles.counter, { color: c.text }]}
                accessibilityLiveRegion="polite"
              >
                {over ? `+${count - TEXT_MAX_CHARS} 초과 · ` : ''}
                {count}/{TEXT_MAX_CHARS}
              </Text>
            </View>
            <Pressable
              onPress={() => sendText(text)}
              disabled={over || count === 0}
              accessibilityRole="button"
              accessibilityState={{ disabled: over || count === 0 }}
              style={[styles.button, { backgroundColor: over || count === 0 ? c.fill : c.inverse }]}
            >
              <Text
                allowFontScaling={false}
                style={[styles.buttonText, { color: over || count === 0 ? c.hint : c.inverseText }]}
              >
                보내기
              </Text>
            </Pressable>
          </View>
        )}

        {phase.kind === 'needs_app' && (
          <View style={styles.center}>
            <Text allowFontScaling={false} style={[styles.title, { color: c.text }]}>
              {phase.message}
            </Text>
            <Text allowFontScaling={false} style={[styles.body, { color: c.sub }]}>
              앱이 열리지 않으면 홈 화면에서 jupjup을 직접 열어 주세요.
            </Text>
            <Pressable
              style={[styles.button, { backgroundColor: c.inverse }]}
              // 앱이 열리면 확장은 스스로 닫힌다. 열리지 않는 iOS 버전도 있어서 안내 문구를 같이 둔다
              onPress={() => openHostApp('?from=share')}
            >
              <Text allowFontScaling={false} style={[styles.buttonText, { color: c.inverseText }]}>
                앱 열기
              </Text>
            </Pressable>
          </View>
        )}

        {phase.kind === 'error' && (
          <View style={styles.center}>
            <Text allowFontScaling={false} style={[styles.title, { color: c.text }]}>
              {phase.message}
            </Text>
            <Pressable style={[styles.button, { backgroundColor: c.inverse }]} onPress={phase.retry}>
              <Text allowFontScaling={false} style={[styles.buttonText, { color: c.inverseText }]}>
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
  logoSub: { fontSize: 10 },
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
});
