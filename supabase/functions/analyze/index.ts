// POST /analyze  { capture_id }  — 검토 탭 "다시 시도" (5-1)
//   failed 이거나, analyzing에 2분 넘게 머문 capture만 다시 분석한다. 202 즉시 응답 → 백그라운드 분석.
//   인증: apikey(publishable) + Authorization: Bearer <사용자 JWT>
import { authenticateUser, background, json } from "../_shared/auth.ts";
import { startAnalysis } from "../_shared/analyze.ts";
import { withCors } from "../_shared/cors.ts";

const STUCK_MS = 2 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default withCors({
  async fetch(req: Request): Promise<Response> {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
    const auth = await authenticateUser(req);
    if (!auth.ok) return auth.response;
    const { admin, userId } = auth;

    const body = await req.json().catch(() => null);
    const captureId = body?.capture_id;
    if (typeof captureId !== "string" || !UUID_RE.test(captureId)) return json(400, { error: "invalid_capture_id" });

    const { data: cap, error } = await admin.from("captures").select("id, status, created_at, analyzed_at")
      .eq("id", captureId).eq("user_id", userId).maybeSingle();
    if (error) return json(500, { error: "internal" });
    if (!cap) return json(404, { error: "capture_not_found" });

    const stuck = cap.status === "analyzing" && Date.now() - new Date(cap.created_at).getTime() > STUCK_MS;
    if (cap.status !== "failed" && !stuck) return json(409, { error: "not_retryable", status: cap.status });

    // 지난 시도의 후보(검토 전)는 지우고 처음부터
    const del = await admin.from("candidates").delete().eq("capture_id", captureId).eq("state", "pending");
    if (del.error) return json(500, { error: "internal" });
    const upd = await admin.from("captures")
      .update({ status: "analyzing", error: null, analyzed_at: null, llm_output: null })
      .eq("id", captureId).eq("user_id", userId);
    if (upd.error) return json(500, { error: "internal" });

    background(startAnalysis(admin, captureId), "analyze");
    return json(202, { capture_id: captureId, status: "analyzing" });
  },
});
