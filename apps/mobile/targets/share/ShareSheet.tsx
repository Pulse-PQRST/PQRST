// iOS 공유 시트 (F1 텍스트 · F2 스크린샷) — plan.md §2
//   텍스트 ≤300자 → 바로 전송 → "보냈어요" → 자동 닫힘 → 원래 앱으로 돌아감
//   텍스트 >300자 → 시트에서 직접 줄이기(1-3b) → 보내기
//   URL만 (선택 없이 Safari 공유 버튼) → 빈 입력창 + "공유할 문장을 붙여넣어 주세요"
//   이미지 → 축소(JPEG) → 바로 전송 (2-4 '문질러 선택' 없음, 크롭·마크업은 OS 2-2에서)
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
  const data = useRef<SharedData | null>(null);
  const clientId = useRef(newClientId());
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'sending' });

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
    const d = getSharedData();
    data.current = d;
    const image = d?.images?.[0];
    const t = initialText(d);
    queueEvent('share_opened', {
      kind: image ? 'image' : 'text',
      chars: image ? null : charCount(t),
      has_url: !!(d?.url || d?.webpageUrl),
    });

    if (image) {
      sendImage(image);
    } else if (!t) {
      setPhase({ kind: 'edit', reason: 'no_text' });
    } else if (charCount(t) > TEXT_MAX_CHARS) {
      queueEvent('share_over_limit', { chars: charCount(t) });
      setText(t);
      setPhase({ kind: 'edit', reason: 'over_limit' });
    } else {
      sendText(t);
    }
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
          <Pressable onPress={cancel} hitSlop={12} accessibilityRole="button">
            <Text allowFontScaling={false} style={[styles.headerButton, { color: c.accent }]}>
              취소
            </Text>
          </Pressable>
          <Text allowFontScaling={false} style={[styles.headerTitle, { color: c.text }]}>
            표현 저장
          </Text>
          {phase.kind === 'edit' ? (
            <Pressable
              onPress={() => sendText(text)}
              disabled={over || count === 0}
              hitSlop={12}
              accessibilityRole="button"
            >
              <Text
                allowFontScaling={false}
                style={[styles.headerButton, styles.bold, { color: over || count === 0 ? c.sub : c.accent }]}
              >
                보내기
              </Text>
            </Pressable>
          ) : (
            <View style={{ width: 48 }} />
          )}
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
            <Text allowFontScaling={false} style={styles.check}>
              ✓
            </Text>
            <Text allowFontScaling={false} style={[styles.title, { color: c.text }]}>
              보냈어요
            </Text>
            <Text allowFontScaling={false} style={[styles.body, { color: c.sub }]}>
              분석이 끝나면 검토 탭에 보여요.
            </Text>
          </View>
        )}

        {phase.kind === 'edit' && (
          <View style={styles.editor}>
            <Text allowFontScaling={false} style={[styles.body, { color: c.sub }]}>
              {phase.reason === 'over_limit'
                ? `${TEXT_MAX_CHARS}자까지 보낼 수 있어요. 저장하고 싶은 부분만 남겨 주세요.`
                : '공유할 문장을 붙여넣거나 입력해 주세요.'}
            </Text>
            <TextInput
              allowFontScaling={false}
              multiline
              autoFocus
              value={text}
              onChangeText={setText}
              style={[styles.input, { color: c.text, borderColor: c.border }]}
              textAlignVertical="top"
            />
            <Text
              allowFontScaling={false}
              style={[styles.counter, { color: over ? c.danger : c.sub }]}
              accessibilityLiveRegion="polite"
            >
              {count} / {TEXT_MAX_CHARS}
            </Text>
          </View>
        )}

        {phase.kind === 'needs_app' && (
          <View style={styles.center}>
            <Text allowFontScaling={false} style={[styles.title, { color: c.text }]}>
              {phase.message}
            </Text>
            <Text allowFontScaling={false} style={[styles.body, { color: c.sub }]}>
              앱이 열리지 않으면 홈 화면에서 PQRST를 직접 열어 주세요.
            </Text>
            <Pressable
              style={[styles.button, { backgroundColor: c.accent }]}
              // 앱이 열리면 확장은 스스로 닫힌다. 열리지 않는 iOS 버전도 있어서 안내 문구를 같이 둔다
              onPress={() => openHostApp('?from=share')}
            >
              <Text allowFontScaling={false} style={styles.buttonText}>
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
            <Pressable style={[styles.button, { backgroundColor: c.accent }]} onPress={phase.retry}>
              <Text allowFontScaling={false} style={styles.buttonText}>
                다시 보내기
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const palette = {
  light: { bg: '#FFFFFF', text: '#000000', sub: '#6C6C70', accent: '#007AFF', border: '#C6C6C8', danger: '#D70015' },
  dark: { bg: '#1C1C1E', text: '#FFFFFF', sub: '#9A9A9F', accent: '#0A84FF', border: '#3A3A3C', danger: '#FF453A' },
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { minHeight: 320, borderTopLeftRadius: 12, borderTopRightRadius: 12, paddingBottom: 24 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  headerTitle: { fontSize: 17, fontWeight: '600' },
  headerButton: { fontSize: 17, minWidth: 48 },
  bold: { fontWeight: '600', textAlign: 'right' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24, flex: 1 },
  check: { fontSize: 44, color: '#34C759' },
  title: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  body: { fontSize: 15, textAlign: 'center' },
  editor: { paddingHorizontal: 16, gap: 8 },
  input: {
    minHeight: 160,
    maxHeight: 280,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    padding: 10,
    fontSize: 16,
  },
  counter: { alignSelf: 'flex-end', fontSize: 13, fontVariant: ['tabular-nums'] },
  button: { marginTop: 8, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
});
