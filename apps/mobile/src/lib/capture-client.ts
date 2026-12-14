// POST /capture 호출 — 앱(JWT)과 공유 확장(capture token)이 같이 쓴다.
// 공유 확장 번들에 들어가므로 supabase-js·AsyncStorage를 import하지 않는다 (확장 메모리 한도).
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

import { base64ToBytes } from './base64';

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** captures_text_len CHECK와 같은 값 */
export const TEXT_MAX_CHARS = 300;
const IMAGE_MAX_SIDE = 1600;

export type CaptureAuth = { kind: 'token'; token: string } | { kind: 'jwt'; jwt: string };
export type CaptureResult =
  { ok: true; captureId: string; status: string } | { ok: false; status: number; code: string };

/** 서로게이트 쌍을 한 글자로 센다 (서버 `[...text].length`와 같게) */
export function charCount(s: string): number {
  return [...s.trim()].length;
}

/** 재전송해도 1건만 생기게 (client_capture_id) */
export function newClientId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function headers(auth: CaptureAuth): Record<string, string> {
  const h: Record<string, string> = { apikey: PUBLISHABLE_KEY };
  if (auth.kind === 'token') h['x-capture-token'] = auth.token;
  else h.authorization = `Bearer ${auth.jwt}`;
  return h;
}

async function post(auth: CaptureAuth, body: BodyInit, extra: Record<string, string> = {}): Promise<CaptureResult> {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/capture`, {
      method: 'POST',
      headers: { ...headers(auth), ...extra },
      body,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 202) return { ok: true, captureId: data.capture_id, status: data.status };
    return { ok: false, status: res.status, code: data.error ?? `http_${res.status}` };
  } catch {
    return { ok: false, status: 0, code: 'network' };
  }
}

export function sendCaptureText(
  auth: CaptureAuth,
  input: { text: string; sourceApp?: string | null; clientId: string },
): Promise<CaptureResult> {
  return post(
    auth,
    JSON.stringify({
      source: auth.kind === 'token' ? 'share_text' : 'in_app_text',
      text: input.text.trim(),
      source_app: input.sourceApp ?? null,
      client_capture_id: input.clientId,
    }),
    { 'content-type': 'application/json' },
  );
}

/**
 * 스크린샷을 긴 변 1600px JPEG로 줄인다 (HEIC는 분석 API가 못 읽어서 항상 JPEG로, docs/questions.md).
 * 확장 메모리 한도 때문에 원본은 메모리에 올리지 않고 파일 URI로만 다룬다. 줄인 JPEG(보통 수백 KB)만 base64로 받는다.
 */
export async function prepareImage(uri: string): Promise<{ uri: string; base64: string | null }> {
  const original = await ImageManipulator.manipulate(uri).renderAsync();
  const { width, height } = original;
  const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(width, height));
  const ref =
    scale < 1
      ? await ImageManipulator.manipulate(uri)
          .resize(width >= height ? { width: Math.round(width * scale) } : { height: Math.round(height * scale) })
          .renderAsync()
      : original;
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: Platform.OS !== 'web' });
  return { uri: saved.uri, base64: saved.base64 ?? null };
}

export async function sendCaptureImage(
  auth: CaptureAuth,
  input: { uri: string; sourceApp?: string | null; clientId: string },
): Promise<CaptureResult> {
  let jpeg: { uri: string; base64: string | null };
  try {
    jpeg = await prepareImage(input.uri);
  } catch {
    return { ok: false, status: 0, code: 'image_prepare_failed' };
  }
  const form = new FormData();
  form.append('source', auth.kind === 'token' ? 'share_image' : 'in_app_image');
  form.append('client_capture_id', input.clientId);
  if (input.sourceApp) form.append('source_app', input.sourceApp);
  if (Platform.OS === 'web') {
    // 브라우저 FormData는 {uri,…} 객체를 '[object Object]' 글자로 보냄 → 파일(Blob)로 (12/14, plan §11.1 웹 사진 추가)
    let blob: Blob;
    try {
      const raw = await (await fetch(jpeg.uri)).blob();
      blob = new Blob([raw], { type: 'image/jpeg' });
    } catch {
      return { ok: false, status: 0, code: 'image_prepare_failed' };
    }
    form.append('image', blob, 'capture.jpg');
  } else {
    // 앱·공유 확장의 fetch는 expo/fetch라 RN식 {uri,name,type} 파트를 못 보냄('Unsupported FormDataPart', 12/14 시뮬레이터).
    // expo/fetch가 받는 모양 — name·type + bytes() — 으로 줄인 JPEG 바이트를 넘김
    if (!jpeg.base64) return { ok: false, status: 0, code: 'image_prepare_failed' };
    const bytes = base64ToBytes(jpeg.base64);
    const part = { name: 'capture.jpg', type: 'image/jpeg', size: bytes.length, bytes: async () => bytes };
    form.append('image', part as unknown as Blob);
  }
  return post(auth, form);
}

/** 서버 오류 코드 → 사용자 문구 */
export function captureErrorMessage(code: string): string {
  switch (code) {
    case 'network':
      return '인터넷 연결을 확인하고 다시 보내 주세요.';
    case 'onboarding_required':
      return '앱에서 학습 언어를 먼저 정해 주세요.';
    case 'invalid_capture_token':
    case 'missing_capture_token':
      return '앱을 한 번 열어 주세요. 연결을 다시 만들어요.';
    case 'text_too_long':
      return `${TEXT_MAX_CHARS}자 이하로 줄여 주세요.`;
    case 'image_too_large':
      return '이미지가 너무 커요.';
    case 'unsupported_image_type':
    case 'image_prepare_failed':
      return '이 이미지는 보낼 수 없어요.';
    default:
      return '보내지 못했어요. 잠시 뒤 다시 시도해 주세요.';
  }
}
