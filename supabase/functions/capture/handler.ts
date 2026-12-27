// POST /capture — 공유 시트·앱 안 입력 1건을 받아 captures 행을 만들고 202로 바로 응답한다.
// 분석(analyze)은 응답 뒤 백그라운드에서 돈다.
//
// 인증 (호출자는 코드에서 확인) — 둘 다 apikey: <publishable> 필수
//   - 앱 안:     + Authorization: Bearer <사용자 JWT>   → source in_app_text · in_app_image
//                Android 공유 받기는 확장 없이 앱 세션으로 보내서, JWT로 share_text·share_image도 받는다
//   - 공유 시트: + X-Capture-Token: pqc_…               → source share_text · share_image
//
// 요청 본문
//   - 텍스트: application/json   { source, text, source_app?, client_capture_id? }
//   - 이미지: multipart/form-data  source, image(File), source_app?, client_capture_id?
//   client_capture_id(uuid)를 주면 재시도해도 행이 하나만 생긴다 (공유 확장 네트워크 재시도용).
//
// 응답: 202 { capture_id, status }  ·  오류: { error: <code> } (하루 상한을 넘으면 429 daily_limit)

import { sha256Hex } from "../_shared/crypto.ts";

export const TEXT_MAX_CHARS = 300; // captures_text_len CHECK와 같은 값
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024; // captures 버킷 file_size_limit와 같은 값
export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
  "image/webp": "webp",
};
const SOURCE_APP_MAX = 100;

type Source = "share_text" | "share_image" | "in_app_text" | "in_app_image";
const SHARE_SOURCES: Source[] = ["share_text", "share_image"];
const IN_APP_SOURCES: Source[] = ["in_app_text", "in_app_image"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** index.ts가 확인한 호출자 */
export type Auth = { mode: "user"; userId: string } | { mode: "publishable" };

export interface CaptureRow {
  id: string;
  user_id: string;
  lang: string;
  source: Source;
  raw_text: string | null;
  image_path: string | null;
  source_app: string | null;
}

/** 테스트에선 가짜로 바꾼다 */
export interface CaptureDeps {
  findActiveToken(tokenHash: string): Promise<{ id: string; user_id: string } | null>;
  /** undefined = profiles 행 없음, null = 온보딩 전 */
  getTargetLang(userId: string): Promise<string | null | undefined>;
  findCapture(id: string): Promise<{ user_id: string; status: string } | null>;
  /** 오늘 보낼 수 있는 만큼 다 보냈는지 (사진은 따로 더 적다) */
  limitReached(userId: string, image: boolean): Promise<boolean>;
  uploadImage(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  removeImage(path: string): Promise<void>;
  /** 동시에 온 요청으로 하루 상한을 넘으면 DailyLimitError */
  insertCapture(row: CaptureRow): Promise<void>;
  logEvent(userId: string, name: string, props: Record<string, unknown>): Promise<void>;
  touchToken(tokenId: string): Promise<void>;
  startAnalysis(captureId: string): Promise<void>;
  background(task: Promise<unknown>): void;
  newId(): string;
}

export class DailyLimitError extends Error {}

class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

const json = (status: number, body: unknown) => Response.json(body, { status });

export async function handleCapture(req: Request, auth: Auth, deps: CaptureDeps): Promise<Response> {
  try {
    if (req.method !== "POST") throw new HttpError(405, "method_not_allowed");

    // 1. 호출자
    let userId: string;
    let tokenId: string | null = null;
    if (auth.mode === "user") {
      userId = auth.userId;
    } else {
      const token = req.headers.get("x-capture-token")?.trim();
      if (!token) throw new HttpError(401, "missing_capture_token");
      const found = await deps.findActiveToken(await sha256Hex(token));
      if (!found) throw new HttpError(401, "invalid_capture_token");
      userId = found.user_id;
      tokenId = found.id;
    }

    // 2. 본문
    const input = await parseBody(req);
    const allowed = auth.mode === "user" ? [...IN_APP_SOURCES, ...SHARE_SOURCES] : SHARE_SOURCES;
    if (!allowed.includes(input.source)) throw new HttpError(403, "source_not_allowed");

    // 3. 같은 client_capture_id로 다시 온 요청이면 기존 행을 그대로 돌려준다
    const id = input.clientId ?? deps.newId();
    if (input.clientId) {
      const existing = await deps.findCapture(id);
      if (existing) {
        if (existing.user_id !== userId) throw new HttpError(409, "capture_id_conflict");
        return json(202, { capture_id: id, status: existing.status, duplicate_request: true });
      }
    }

    // 4. 학습 언어 (captures.lang)
    const lang = await deps.getTargetLang(userId);
    if (lang === undefined) throw new HttpError(404, "profile_not_found");
    if (!lang) throw new HttpError(409, "onboarding_required");

    if (await deps.limitReached(userId, !!input.image)) throw new HttpError(429, "daily_limit");

    // 5. 이미지는 먼저 올리고, 행 생성이 실패하면 지운다
    let imagePath: string | null = null;
    if (input.image) {
      imagePath = `${userId}/${id}.${IMAGE_TYPES[input.image.type]}`;
      await deps.uploadImage(imagePath, input.image.bytes, input.image.type);
    }
    try {
      await deps.insertCapture({
        id,
        user_id: userId,
        lang,
        source: input.source,
        raw_text: input.text,
        image_path: imagePath,
        source_app: input.sourceApp,
      });
    } catch (e) {
      // 끊긴 요청을 바로 다시 보내면 먼저 온 요청이 그사이 행을 만들었을 수 있다. 사진 경로가 같으므로 지우면 안 된다
      //   행이 있는지 확인하지 못했을 때도 지우지 않는다 (남는 사진은 계정을 지울 때 함께 지워진다)
      const made = await deps.findCapture(id);
      if (made?.user_id === userId) {
        return json(202, { capture_id: id, status: made.status, duplicate_request: true });
      }
      if (imagePath) await deps.removeImage(imagePath).catch(() => {});
      if (e instanceof DailyLimitError) throw new HttpError(429, "daily_limit");
      throw e;
    }

    // 6. 응답 뒤 작업: 분석, 토큰 사용 시각, share_sent 이벤트
    deps.background(deps.startAnalysis(id));
    if (tokenId) deps.background(deps.touchToken(tokenId));
    if (SHARE_SOURCES.includes(input.source)) {
      deps.background(deps.logEvent(userId, "share_sent", {
        capture_id: id,
        source: input.source,
        chars: input.text ? [...input.text].length : null,
        image_bytes: input.image?.bytes.byteLength ?? null,
        source_app: input.sourceApp,
      }));
    }

    return json(202, { capture_id: id, status: "analyzing" });
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.code });
    console.error(JSON.stringify({ fn: "capture", error: String(e) }));
    return json(500, { error: "internal" });
  }
}

interface ParsedInput {
  source: Source;
  text: string | null;
  image: { bytes: Uint8Array; type: string } | null;
  sourceApp: string | null;
  clientId: string | null;
}

async function parseBody(req: Request): Promise<ParsedInput> {
  const type = req.headers.get("content-type") ?? "";
  let source: unknown, text: unknown, sourceApp: unknown, clientId: unknown;
  let image: { bytes: Uint8Array; type: string } | null = null;

  if (type.startsWith("application/json")) {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") throw new HttpError(400, "invalid_body");
    ({ source, text, source_app: sourceApp, client_capture_id: clientId } = body as Record<string, unknown>);
  } else if (type.startsWith("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    if (!form) throw new HttpError(400, "invalid_body");
    source = form.get("source");
    sourceApp = form.get("source_app");
    clientId = form.get("client_capture_id");
    const file = form.get("image");
    if (file instanceof File) {
      if (!(file.type in IMAGE_TYPES)) throw new HttpError(415, "unsupported_image_type");
      if (file.size > IMAGE_MAX_BYTES) throw new HttpError(413, "image_too_large");
      if (file.size === 0) throw new HttpError(400, "empty_image");
      image = { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type };
    }
  } else {
    throw new HttpError(415, "unsupported_content_type");
  }

  if (typeof source !== "string" || ![...SHARE_SOURCES, ...IN_APP_SOURCES].includes(source as Source)) {
    throw new HttpError(400, "invalid_source");
  }
  const isImage = source.endsWith("_image");

  let cleanText: string | null = null;
  if (isImage) {
    if (!image) throw new HttpError(400, "missing_image");
  } else {
    if (typeof text !== "string" || text.trim() === "") throw new HttpError(400, "empty_text");
    cleanText = text.trim();
    if ([...cleanText].length > TEXT_MAX_CHARS) throw new HttpError(422, "text_too_long");
  }

  let cleanClientId: string | null = null;
  if (clientId !== undefined && clientId !== null && clientId !== "") {
    if (typeof clientId !== "string" || !UUID_RE.test(clientId)) throw new HttpError(400, "invalid_client_capture_id");
    cleanClientId = clientId.toLowerCase();
  }

  const app = typeof sourceApp === "string" && sourceApp.trim() ? sourceApp.trim().slice(0, SOURCE_APP_MAX) : null;

  return {
    source: source as Source,
    text: cleanText,
    image: isImage ? image : null,
    sourceApp: app,
    clientId: cleanClientId,
  };
}
