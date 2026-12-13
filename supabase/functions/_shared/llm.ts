// LLM 호출 기록 + 하루 예산 상한 (plan.md §13.3, §13.6 순서 2)
//   - 호출 전: 오늘(Asia/Seoul) llm_calls 합계 ≥ app_settings.llm_daily_budget_usd 이면 부르지 않고 LlmError("budget_exceeded")
//     → analyze는 failed·llm_budget_exceeded, grade는 규칙 채점으로 (지금 LLM 실패 처리와 같음)
//   - 호출 뒤: 응답 usage(토큰)·지연·성공 여부를 llm_calls에 1행. cost_usd는 DB 트리거가 llm_prices로 계산 (v3)
//   - 기록·예산 확인이 실패해도 LLM 호출 자체는 막지 않음 (기록 때문에 사용자 기능이 멈추면 안 됨)
import type { SupabaseClient } from "@supabase/supabase-js";
import { type CallClaude, claudeFromEnv, type ClaudeRequest, LlmError, modelFromEnv } from "./anthropic.ts";

export interface LlmCallRow {
  user_id: string | null;
  fn: string;
  model: string;
  effort: string | null;
  prompt_version: string | null;
  capture_id: string | null;
  review_log_id: string | null;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  latency_ms: number;
  ok: boolean;
  error_code: string | null;
}

export interface LlmLedger {
  /** {spent, budget} USD. budget null이면 상한 없음 */
  budgetStatus(): Promise<{ spent: number; budget: number | null }>;
  record(row: LlmCallRow): Promise<void>;
}

/** Anthropic usage → 토큰 칸 */
export function usageTokens(usage: unknown) {
  // deno-lint-ignore no-explicit-any
  const u = (usage ?? {}) as any;
  const n = (v: unknown) => (Number.isFinite(v) && (v as number) >= 0 ? Math.round(v as number) : 0);
  return {
    input_tokens: n(u.input_tokens),
    output_tokens: n(u.output_tokens),
    cache_read_tokens: n(u.cache_read_input_tokens),
    cache_write_tokens: n(u.cache_creation_input_tokens),
  };
}

const BUDGET_CACHE_MS = 10_000;

/** base 호출을 감싸서 예산 확인·기록을 붙인다. req.log가 없으면 fn 'other' */
export function metered(base: CallClaude, ledger: LlmLedger, opts: { now?: () => number } = {}): CallClaude {
  const now = opts.now ?? (() => Date.now());
  let cache: { at: number; spent: number; budget: number | null } | null = null;

  return async (req: ClaudeRequest) => {
    // 1) 예산
    try {
      if (!cache || now() - cache.at > BUDGET_CACHE_MS) {
        const s = await ledger.budgetStatus();
        cache = { at: now(), ...s };
      }
    } catch (e) {
      console.error(JSON.stringify({ fn: "llm", budget_check_error: String(e) }));
    }
    if (cache && cache.budget != null && cache.spent >= cache.budget) {
      throw new LlmError("budget_exceeded", `오늘 LLM 지출 ${cache.spent} ≥ 상한 ${cache.budget} USD`);
    }

    // 2) 호출 + 기록
    const started = now();
    const meta = req.log ?? { fn: "other" as const };
    const row = (ok: boolean, model: string, usage: unknown, error: string | null): LlmCallRow => ({
      user_id: meta.userId ?? null,
      fn: meta.fn,
      model,
      effort: req.effort,
      prompt_version: meta.promptVersion ?? null,
      capture_id: meta.captureId ?? null,
      review_log_id: meta.reviewLogId ?? null,
      ...usageTokens(usage),
      latency_ms: Math.max(0, Math.round(now() - started)),
      ok,
      error_code: error,
    });
    const save = async (r: LlmCallRow) => {
      try {
        await ledger.record(r);
        cache = null; // 다음 호출 때 합계를 다시 읽음
      } catch (e) {
        console.error(JSON.stringify({ fn: "llm", record_error: String(e) }));
      }
    };

    try {
      const res = await base(req);
      await save(row(true, res.model, res.usage, null));
      return res;
    } catch (e) {
      const err = e instanceof LlmError ? e : null;
      await save(row(false, err?.model ?? modelFromEnv(), err?.usage ?? null, err ? err.code : "internal"));
      throw e;
    }
  };
}

export function createLedger(admin: SupabaseClient): LlmLedger {
  return {
    async budgetStatus() {
      const { data, error } = await admin.rpc("llm_budget_status");
      if (error) throw error;
      // deno-lint-ignore no-explicit-any
      const d = data as any;
      const budget = d?.budget_usd;
      return { spent: Number(d?.spent_usd ?? 0), budget: budget == null ? null : Number(budget) };
    },
    async record(row) {
      const { error } = await admin.from("llm_calls").insert(row);
      if (error) throw error;
    },
  };
}

/** Edge Function에서 쓰는 기본: 환경변수 키 + llm_calls 기록·예산 */
export function meteredClaude(admin: SupabaseClient, base: CallClaude = claudeFromEnv()): CallClaude {
  return metered(base, createLedger(admin));
}
