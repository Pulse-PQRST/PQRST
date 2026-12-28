// LLM 호출 기록 + 하루 예산 상한 (전체, 한 사람)
//   - 호출 전: 이 호출이 쓸 수 있는 가장 큰 금액을 DB에 잡는다(llm_reserve). 오늘(Asia/Seoul) 쓴 돈과 잡아 둔 돈을 합쳐
//     동의하지 않은 계정이면 LlmError("consent_required"), 상한을 넘으면 LlmError("budget_exceeded" 전체 | "user_budget_exceeded" 한 사람). 동시에 불러도 상한을 넘지 않는다
//     → 호출부의 기존 LLM 실패 처리를 탄다 (analyze는 failed, grade는 규칙 채점)
//   - 호출 뒤: usage·지연·성공 여부를 llm_calls에 1행 남기고 잡아 둔 금액을 지운다. cost_usd는 DB 트리거가 llm_prices로 계산
//   - 한도를 확인하지 못하면 부르지 않는다(budget_unavailable). 기록만 실패하면 결과는 돌려주고, 잡은 금액은 5분 뒤 풀린다
import type { SupabaseClient } from "@supabase/supabase-js";
import { type CallClaude, claudeFromEnv, type ClaudeRequest, LlmError, modelFromEnv } from "./anthropic.ts";

export interface LlmCallRow {
  user_id: string | null;
  fn: string;
  model: string;
  effort: string | null;
  prompt_version: string | null;
  capture_id: string | null;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  latency_ms: number;
  ok: boolean;
  error_code: string | null;
}

export interface Reservation {
  /** 잡아 둔 금액의 번호. 거절됐으면 null */
  hold: string | null;
  /** consent: AI 전송에 동의하지 않은 계정 (profiles.ai_consent_at) */
  blocked: "total" | "user" | "consent" | null;
}

export interface LlmLedger {
  reserve(r: { userId: string | null; inputTokens: number; outputTokens: number }): Promise<Reservation>;
  record(row: LlmCallRow): Promise<void>;
  release(hold: string): Promise<void>;
}

/** 입력 토큰을 넉넉히 어림한다 (예산을 미리 잡는 용도). 한글·한자는 글자마다 2, 나머지는 1, 사진은 5000 */
export function estimateInputTokens(req: ClaudeRequest): number {
  const text = (s: string) => s.length + (s.match(/[^ -~]/g)?.length ?? 0);
  return req.content.reduce(
    (n, b) => n + (b.type === "text" ? text(b.text) : 5000),
    text(req.system) + text(JSON.stringify(req.schema)),
  );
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

/** 이 호출의 금액을 잡는다. 한도를 넘거나 확인하지 못하면 LlmError */
async function reserve(ledger: LlmLedger, r: Parameters<LlmLedger["reserve"]>[0]): Promise<Reservation> {
  let reserved: Reservation;
  try {
    reserved = await ledger.reserve(r);
  } catch (e) {
    console.error(JSON.stringify({ fn: "llm", budget_check_error: String(e) }));
    throw new LlmError("budget_unavailable", "예산을 확인하지 못했어요");
  }
  if (reserved.blocked === "consent") throw new LlmError("consent_required", "AI 전송에 동의하지 않았어요");
  if (reserved.blocked === "user") throw new LlmError("user_budget_exceeded", "한 사람의 하루 AI 한도를 넘어요");
  if (reserved.blocked) throw new LlmError("budget_exceeded", "오늘 전체 LLM 예산을 넘어요");
  return reserved;
}

/** 지금 이만큼 부를 수 있는지만 본다. 없으면 LlmError. 되돌릴 수 없는 일을 하기 전에 부른다 */
export async function checkBudget(ledger: LlmLedger, r: Parameters<LlmLedger["reserve"]>[0]): Promise<void> {
  const { hold } = await reserve(ledger, r);
  // 못 지운 금액은 5분 뒤 풀린다
  if (hold) await ledger.release(hold).catch(() => {});
}

/** base 호출을 감싸서 예산 확인·기록을 붙인다. req.log가 없으면 fn 'other' */
export function metered(base: CallClaude, ledger: LlmLedger, opts: { now?: () => number } = {}): CallClaude {
  const now = opts.now ?? (() => Date.now());

  return async (req: ClaudeRequest) => {
    const reserved = await reserve(ledger, {
      userId: req.log?.userId ?? null,
      inputTokens: estimateInputTokens(req),
      outputTokens: req.maxTokens,
    });

    const started = now();
    const meta = req.log ?? { fn: "other" as const };
    const row = (ok: boolean, model: string, usage: unknown, error: string | null): LlmCallRow => ({
      user_id: meta.userId ?? null,
      fn: meta.fn,
      model,
      effort: req.effort,
      prompt_version: meta.promptVersion ?? null,
      capture_id: meta.captureId ?? null,
      ...usageTokens(usage),
      latency_ms: Math.max(0, Math.round(now() - started)),
      ok,
      error_code: error,
    });
    const save = async (r: LlmCallRow) => {
      try {
        await ledger.record(r);
        if (reserved.hold) await ledger.release(reserved.hold);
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
    async reserve(r) {
      const { data, error } = await admin.rpc("llm_reserve", {
        p_user_id: r.userId,
        p_model: modelFromEnv(),
        p_input_tokens: r.inputTokens,
        p_output_tokens: r.outputTokens,
      });
      if (error) throw error;
      return data as Reservation;
    },
    async record(row) {
      let { error } = await admin.from("llm_calls").insert(row);
      // 부르는 사이 계정이 지워졌으면(외래 키 오류) 주인 없이 남긴다. 안 남기면 그 비용이 전체 예산에서 빠진다
      if (error?.code === "23503") ({ error } = await admin.from("llm_calls").insert({ ...row, user_id: null }));
      if (error) throw error;
    },
    async release(hold) {
      const { error } = await admin.from("llm_holds").delete().eq("id", hold);
      if (error) throw error;
    },
  };
}

/** Edge Function에서 쓰는 기본: 환경변수 키 + llm_calls 기록·예산 */
export function meteredClaude(admin: SupabaseClient, base: CallClaude = claudeFromEnv()): CallClaude {
  return metered(base, createLedger(admin));
}
