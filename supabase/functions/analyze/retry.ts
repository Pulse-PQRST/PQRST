/** analyzing에 이보다 오래 머물면 멈춘 것으로 보고 다시 분석할 수 있다 */
const STUCK_MS = 2 * 60 * 1000;

export interface RetryCapture {
  status: string;
  created_at: string;
  analysis_started_at: string | null;
  image_path: string | null;
  reviewed_at: string | null;
  dismissed_at: string | null;
}

/** 다시 분석할 수 없는 이유(409로 돌려줄 값). 할 수 있으면 null. newImage: 스크린샷의 영역을 다시 지정했다 */
export function retryRefusal(
  cap: RetryCapture,
  { newImage, now = Date.now() }: { newImage: boolean; now?: number },
): { error: string; status?: string } | null {
  // 지웠거나 검토를 끝낸 글은 다시 분석하지 않는다
  if (cap.reviewed_at || cap.dismissed_at) return { error: "already_reviewed" };
  if (newImage && !cap.image_path) return { error: "not_an_image_capture" };
  if (cap.status === "failed") return null;
  if (cap.status === "analyzing") {
    const startedAt = new Date(cap.analysis_started_at ?? cap.created_at).getTime();
    if (now - startedAt > STUCK_MS) return null;
  } else if (newImage) return null; // 분석이 끝난 스크린샷도 영역은 다시 지정할 수 있다
  return { error: "not_retryable", status: cap.status };
}
