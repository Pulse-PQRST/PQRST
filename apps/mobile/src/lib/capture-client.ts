// POST /capture 호출 — 앱(JWT)과 공유 확장(capture token)이 같이 쓴다.
// 공유 확장 번들에 들어가므로 supabase-js·AsyncStorage를 import하지 않는다 (확장 메모리 한도).
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

import { t } from '@/i18n';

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
  input: { text: string; sourceApp?: string | null; clientId: string; share?: boolean },
): Promise<CaptureResult> {
  return post(
    auth,
    JSON.stringify({
      // share: Android 공유 받기 — 앱 세션(JWT)이지만 공유로 센다 (H1)
      source: auth.kind === 'token' || input.share ? 'share_text' : 'in_app_text',
      text: input.text.trim(),
      source_app: input.sourceApp ?? null,
      client_capture_id: input.clientId,
    }),
    { 'content-type': 'application/json' },
  );
}

/**
 * 스크린샷을 긴 변 1600px JPEG로 줄인다 (HEIC는 분석 API가 못 읽어서 항상 JPEG로).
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
  input: { uri: string; sourceApp?: string | null; clientId: string; share?: boolean },
): Promise<CaptureResult> {
  let jpeg: { uri: string; base64: string | null };
  try {
    jpeg = await prepareImage(input.uri);
  } catch {
    return { ok: false, status: 0, code: 'image_prepare_failed' };
  }
  const form = new FormData();
  form.append('source', auth.kind === 'token' || input.share ? 'share_image' : 'in_app_image');
  form.append('client_capture_id', input.clientId);
  if (input.sourceApp) form.append('source_app', input.sourceApp);
  if (Platform.OS === 'web') {
    // 브라우저 FormData는 {uri,…} 객체를 '[object Object]' 글자로 보냄 → 파일(Blob)로
    let blob: Blob;
    try {
      const raw = await (await fetch(jpeg.uri)).blob();
      blob = new Blob([raw], { type: 'image/jpeg' });
    } catch {
      return { ok: false, status: 0, code: 'image_prepare_failed' };
    }
    form.append('image', blob, 'capture.jpg');
  } else {
    // 앱·공유 확장의 fetch는 expo/fetch라 RN식 {uri,name,type} 파트를 못 보냄('Unsupported FormDataPart').
    // expo/fetch가 받는 모양 — name·type + bytes() — 으로 줄인 JPEG 바이트를 넘김
    if (!jpeg.base64) return { ok: false, status: 0, code: 'image_prepare_failed' };
    const bytes = base64ToBytes(jpeg.base64);
    const part = { name: 'capture.jpg', type: 'image/jpeg', size: bytes.length, bytes: async () => bytes };
    form.append('image', part as unknown as Blob);
  }
  return post(auth, form);
}

/** 잘라낼 영역 — 원본 이미지 픽셀 기준 */
export interface CropRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

/**
 * 인식 영역 다시 지정: 스크린샷을 crop만큼 잘라 긴 변 1600px JPEG로 /analyze(멀티파트)에 보낸다.
 * uri는 원본(서명 URL 가능). 서버가 capture의 이미지를 바꾸고 검토 전 후보를 지운 뒤 다시 분석한다
 */
export async function reanalyzeWithCrop(
  jwt: string,
  input: { captureId: string; uri: string; crop: CropRect },
): Promise<CaptureResult> {
  let base64: string | null;
  try {
    const cropped = await ImageManipulator.manipulate(input.uri).crop(input.crop).renderAsync();
    const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(cropped.width, cropped.height));
    const ref =
      scale < 1
        ? await ImageManipulator.manipulate(input.uri)
            .crop(input.crop)
            .resize(
              cropped.width >= cropped.height
                ? { width: Math.round(cropped.width * scale) }
                : { height: Math.round(cropped.height * scale) },
            )
            .renderAsync()
        : cropped;
    base64 = (await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true })).base64 ?? null;
  } catch {
    return { ok: false, status: 0, code: 'image_prepare_failed' };
  }
  if (!base64) return { ok: false, status: 0, code: 'image_prepare_failed' };
  const bytes = base64ToBytes(base64);
  const form = new FormData();
  form.append('capture_id', input.captureId);
  form.append('image', { name: 'crop.jpg', type: 'image/jpeg', size: bytes.length, bytes: async () => bytes } as unknown as Blob);
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/analyze`, {
      method: 'POST',
      headers: headers({ kind: 'jwt', jwt }),
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 202) return { ok: true, captureId: data.capture_id, status: data.status };
    return { ok: false, status: res.status, code: data.error ?? `http_${res.status}` };
  } catch {
    return { ok: false, status: 0, code: 'network' };
  }
}

/** 서버 오류 코드 → 사용자 문구 */
export function captureErrorMessage(code: string): string {
  switch (code) {
    case 'network':
      return t.errors.capture.network;
    // 공유 확장을 온보딩 전에 쓴 경우 (계정·capture token이 아직 없음)
    case 'onboarding_required':
    case 'invalid_capture_token':
    case 'missing_capture_token':
      return t.errors.capture.setupRequired;
    case 'text_too_long':
      return t.errors.capture.textTooLong(TEXT_MAX_CHARS);
    case 'image_too_large':
      return t.errors.capture.imageTooLarge;
    case 'unsupported_image_type':
    case 'image_prepare_failed':
      return t.errors.capture.imageUnsupported;
    default:
      return t.errors.capture.other;
  }
}
