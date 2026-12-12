import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * capture 1건 분석 (Claude Haiku 5.5, effort high 1회).
 *
 * TODO(12/14, F1 + analyze): 아직 구현 전. 지금은 아무것도 하지 않고 captures.status는 'analyzing'에 머문다.
 * 구현할 것: 기존 뜻 조회(n-gram ↔ norm_key) → 프롬프트(_shared/prompts/) → candidates 생성 →
 * status done/failed/duplicate + model·prompt_version·llm_output·analyzed_at 기록.
 */
export async function startAnalysis(_admin: SupabaseClient, captureId: string): Promise<void> {
  console.log(JSON.stringify({ fn: "analyze", capture_id: captureId, note: "not implemented yet" }));
}
