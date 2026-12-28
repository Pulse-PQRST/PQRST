// POST /capture 호출 — 앱(JWT)과 공유 확장(capture token)이 같이 쓴다.
// 공유 확장 번들에 들어가므로 supabase-js·AsyncStorage를 import하지 않는다 (확장 메모리 한도).
import { ImageManipulator, type ImageRef, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

import { t } from '@/i18n';

import { base64ToBytes } from './base64';
import { trackedFetch } from './connection';
import { MAX_SIDE, uploadMaxSide } from './image-size';
import { TEXT_MAX_CHARS } from './text-limit';

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

export type CaptureAuth = { kind: 'token'; token: string } | { kind: 'jwt'; jwt: string };
export type CaptureResult =
  { ok: true; captureId: string; status: string } | { ok: false; status: number; code: string };

function headers(auth: CaptureAuth): Record<string, string> {
  const h: Record<string, string> = { apikey: PUBLISHABLE_KEY };
  if (auth.kind === 'token') h['x-capture-token'] = auth.token;
  else h.authorization = `Bearer ${auth.jwt}`;
  return h;
}

async function post(fn: 'capture' | 'analyze', auth: CaptureAuth, body: BodyInit, extra: Record<string, string> = {}): Promise<CaptureResult> {
  try {
    const res = await trackedFetch(`${SUPABASE_URL}/functions/v1/${fn}`, {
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
    'capture',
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
 * 스크린샷을 긴 변 1600px(아주 긴 것은 2576px) JPEG로 줄인다 (HEIC는 분석 API가 못 읽어서 항상 JPEG로).
 * 확장 메모리 한도 때문에 원본은 메모리에 올리지 않고 파일 URI로만 다룬다. 줄인 JPEG(보통 수백 KB)만 base64로 받는다.
 */
export async function prepareImage(uri: string): Promise<{ uri: string; base64: string | null }> {
  // 읽을 때부터 줄인다. 카메라 사진(4,800만 화소)을 그대로 펼치면 200MB 가까이 써서 확장이 꺼진다
  const load = (side: number) => ImageManipulator.manipulate(uri, { maxWidth: side, maxHeight: side }).renderAsync();
  let ref = await load(MAX_SIDE);
  // 긴 사진인지는 읽어 봐야 안다. 폭이 좁아서 크게 다시 읽어도 메모리를 많이 쓰지 않는다
  const side = uploadMaxSide(ref.width, ref.height);
  if (side > MAX_SIDE) ref = await load(side);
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
  return post('capture', auth, form);
}

/** 잘라낼 영역 — 원본 이미지 픽셀 기준 */
export interface CropRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

/**
 * 인식 영역 다시 지정: 스크린샷을 crop만큼 잘라 보낼 크기(uploadMaxSide)의 JPEG로 /analyze(멀티파트)에 보낸다.
 * image는 자르기 화면이 받아 둔 원본. 주소로 다시 받으면 연결이 끊겼을 때 '보낼 수 없는 사진'으로 잘못 알린다. 서버가 capture의 이미지를 바꾸고 검토 전 후보를 지운 뒤 다시 분석한다
 */
export async function reanalyzeWithCrop(
  auth: CaptureAuth,
  input: { captureId: string; image: ImageRef; crop: CropRect },
): Promise<CaptureResult> {
  let base64: string | null;
  try {
    const cropped = await ImageManipulator.manipulate(input.image).crop(input.crop).renderAsync();
    const scale = Math.min(1, uploadMaxSide(cropped.width, cropped.height) / Math.max(cropped.width, cropped.height));
    const ref =
      scale < 1
        ? await ImageManipulator.manipulate(input.image)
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
  return post('analyze', auth, form);
}

/** 똑같이 다시 보내도 안 되는 오류. 공유 화면에서 '다시 보내기'를 보이지 않는다 */
export const resendUseless = (code: string): boolean =>
  ['daily_limit', 'text_too_long', 'image_too_large', 'unsupported_image_type', 'image_prepare_failed'].includes(code);

/** 서버 오류 코드 → 사용자 문구 */
export function captureErrorMessage(code: string): string {
  switch (code) {
    case 'network':
      return t.errors.capture.network;
    // 로그아웃했거나(capture token 없음) 온보딩을 마치지 않고 공유한 경우
    case 'onboarding_required':
    case 'invalid_capture_token':
    case 'missing_capture_token':
      return t.errors.capture.setupRequired;
    case 'text_too_long':
      return t.errors.capture.textTooLong(TEXT_MAX_CHARS);
    case 'daily_limit':
      return t.errors.capture.dailyLimit;
    case 'image_too_large':
      return t.errors.capture.imageTooLarge;
    case 'unsupported_image_type':
    case 'image_prepare_failed':
      return t.errors.capture.imageUnsupported;
    default:
      return t.errors.capture.other;
  }
}
