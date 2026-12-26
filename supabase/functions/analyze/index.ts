// POST /analyze — 검토 탭 "다시 시도" · "영역 다시 지정"(스크린샷 재인식)
//   - JSON { capture_id }: failed 이거나, analyzing에 2분 넘게 머문 capture만 다시 분석
//   - multipart capture_id + image(File): 스크린샷 capture의 이미지를 사용자가 자른 것으로 바꾸고 다시 분석
//       (검토가 끝나지 않았고 분석 중이 아닐 때. 이미 저장된 후보는 그대로, 검토 전 후보만 지움)
//   202 즉시 응답 → 백그라운드 분석. 인증: apikey(publishable) + Authorization: Bearer <사용자 JWT>
import { authenticateUser, background, json } from "../_shared/auth.ts";
import { startAnalysis } from "../_shared/analyze.ts";
import { withCors } from "../_shared/cors.ts";
import { IMAGE_MAX_BYTES, IMAGE_TYPES } from "../capture/handler.ts";

const STUCK_MS = 2 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default withCors({
  async fetch(req: Request): Promise<Response> {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
    const auth = await authenticateUser(req);
    if (!auth.ok) return auth.response;
    const { admin, userId } = auth;

    let captureId: unknown;
    let image: File | null = null;
    if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
      const form = await req.formData().catch(() => null);
      if (!form) return json(400, { error: "invalid_body" });
      captureId = form.get("capture_id");
      const f = form.get("image");
      if (!(f instanceof File)) return json(400, { error: "missing_image" });
      if (!(f.type in IMAGE_TYPES)) return json(415, { error: "unsupported_image_type" });
      if (f.size > IMAGE_MAX_BYTES) return json(413, { error: "image_too_large" });
      if (f.size === 0) return json(400, { error: "empty_image" });
      image = f;
    } else {
      captureId = (await req.json().catch(() => null))?.capture_id;
    }
    if (typeof captureId !== "string" || !UUID_RE.test(captureId)) return json(400, { error: "invalid_capture_id" });

    const { data: cap, error } = await admin.from("captures")
      .select("id, status, created_at, analysis_started_at, image_path, reviewed_at, dismissed_at")
      .eq("id", captureId).eq("user_id", userId).maybeSingle();
    if (error) return json(500, { error: "internal" });
    if (!cap) return json(404, { error: "capture_not_found" });

    // 멈춤 = 마지막 분석 시작(analysis_started_at)에서 2분 넘게 analyzing
    const startedAt = new Date(cap.analysis_started_at ?? cap.created_at).getTime();
    const stuck = cap.status === "analyzing" && Date.now() - startedAt > STUCK_MS;
    const patch: Record<string, unknown> = {
      status: "analyzing",
      error: null,
      analyzed_at: null,
      llm_output: null,
      analysis_started_at: new Date().toISOString(),
    };
    let oldImage: string | null = null;
    // 지웠거나 검토를 끝낸 글은 다시 분석하지 않는다
    if (cap.reviewed_at || cap.dismissed_at) return json(409, { error: "already_reviewed" });
    if (image) {
      // 재인식: 스크린샷이고, 분석 중이 아님(멈춘 것은 됨)
      if (!cap.image_path) return json(409, { error: "not_an_image_capture" });
      if (cap.status === "analyzing" && !stuck) return json(409, { error: "not_retryable", status: cap.status });
      // 이미 저장한 표현이 있으면(자동 저장·중복 재저장) 다시 분석하면 같은 뜻이 또 재저장(Again)돼서 막음
      const { count: savedCount, error: e2 } = await admin.from("candidates").select("id", {
        count: "exact",
        head: true,
      })
        .eq("capture_id", captureId).eq("state", "saved");
      if (e2) return json(500, { error: "internal" });
      if (cap.status === "duplicate" || (savedCount ?? 0) > 0) return json(409, { error: "already_saved" });
      const path = `${userId}/${captureId}-r${Date.now()}.${IMAGE_TYPES[image.type]}`;
      const up = await admin.storage.from("captures").upload(path, new Uint8Array(await image.arrayBuffer()), {
        contentType: image.type,
        upsert: false,
      });
      if (up.error) return json(500, { error: "upload_failed" });
      patch.image_path = path;
      oldImage = cap.image_path;
    } else if (cap.status !== "failed" && !stuck) {
      return json(409, { error: "not_retryable", status: cap.status });
    }

    // 같은 캡처를 두 번 동시에 다시 분석하지 않게 — 읽은 상태 그대로일 때만 바꿈
    const upd = await admin.from("captures").update(patch).eq("id", captureId).eq("user_id", userId)
      .eq("status", cap.status).eq("analysis_started_at", cap.analysis_started_at).select("id");
    if (upd.error || !upd.data?.length) {
      if (patch.image_path) await admin.storage.from("captures").remove([patch.image_path as string]).catch(() => {});
      return upd.error ? json(500, { error: "internal" }) : json(409, { error: "not_retryable" });
    }
    // 지난 시도의 후보(검토 전)는 지우고 처음부터. analysis_started_at을 바꾼 뒤에 지워야
    //   늦게 끝난 옛 분석이 넣은 후보가 남지 않는다 (_shared/analyze.ts insertCandidates)
    const del = await admin.from("candidates").delete().eq("capture_id", captureId).eq("state", "pending");
    if (del.error) {
      await admin.from("captures").update({ status: "failed", error: "internal" }).eq("id", captureId)
        .eq("analysis_started_at", patch.analysis_started_at as string);
      return json(500, { error: "internal" });
    }
    // 원래 이미지는 지움 (관리자 웹은 지금 image_path만 봄)
    if (oldImage) background(admin.storage.from("captures").remove([oldImage]), "analyze_old_image");

    background(startAnalysis(admin, captureId), "analyze");
    return json(202, { capture_id: captureId, status: "analyzing" });
  },
});
