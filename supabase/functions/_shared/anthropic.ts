// Anthropic Messages API 호출 (SDK 없이 fetch)
//   - output_config.format: JSON 스키마 → text 블록에 스키마대로 JSON이 온다
//   - Haiku 5.5는 thinking이 기본으로 켜져 있고 max_tokens에 포함된다 → max_tokens를 넉넉히

const DEFAULT_MODEL = "claude-haiku-5-5";

export type Effort = "low" | "medium" | "high";

export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

/** llm_calls 기록용 — 호출 내용에는 영향 없음 */
export type LlmFn = "analyze" | "sense_match" | "grade" | "next_item" | "define" | "ask" | "other";
export interface LlmLogMeta {
  fn: LlmFn;
  userId?: string | null;
  captureId?: string | null;
  reviewLogId?: string | null;
  promptVersion?: string | null;
}

/** 사용자가 화면을 보며 기다리는 호출(채점, 뜻 찾기) */
export const WAITING_MS = 20_000;

export interface ClaudeRequest {
  system: string;
  content: ContentBlock[];
  schema: Record<string, unknown>;
  effort: Effort;
  maxTokens: number;
  /** 기다릴 시간. 화면 앞에서 기다리는 호출은 짧게 (WAITING_MS). 없으면 100초 */
  timeoutMs?: number;
  log?: LlmLogMeta;
}

export interface ClaudeResult {
  json: unknown;
  model: string;
  stopReason: string | null;
  usage: unknown;
}

export class LlmError extends Error {
  /** 응답은 왔지만 쓸 수 없을 때(max_tokens·refusal·invalid_json)도 토큰은 썼으므로 기록용으로 붙임 */
  usage: unknown = null;
  model: string | null = null;
  constructor(readonly code: string, message?: string) {
    super(message ?? code);
  }
}

export type CallClaude = (req: ClaudeRequest) => Promise<ClaudeResult>;

export function modelFromEnv(): string {
  return Deno.env.get("ANTHROPIC_MODEL") || DEFAULT_MODEL;
}

/** 환경변수 ANTHROPIC_API_KEY(필수), ANTHROPIC_MODEL(선택) */
export function claudeFromEnv(fetchImpl: typeof fetch = fetch): CallClaude {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  const model = modelFromEnv();
  return async (req) => {
    if (!key) throw new LlmError("missing_api_key", "ANTHROPIC_API_KEY가 없어요 (supabase secrets set)");
    return await callClaude(req, { key, model, fetchImpl });
  };
}

export async function callClaude(
  req: ClaudeRequest,
  opts: { key: string; model: string; fetchImpl?: typeof fetch },
): Promise<ClaudeResult> {
  const doFetch = opts.fetchImpl ?? fetch;
  const body = JSON.stringify({
    model: opts.model,
    max_tokens: req.maxTokens,
    system: req.system,
    messages: [{ role: "user", content: req.content }],
    output_config: { effort: req.effort, format: { type: "json_schema", schema: req.schema } },
  });

  // 네트워크 오류·429·5xx만 한 번 더 시도. 시간 초과는 다시 해도 또 그만큼 기다리므로 그만둔다
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    // deno-lint-ignore no-explicit-any
    let data: any;
    try {
      res = await doFetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": opts.key,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
        },
        body,
        signal: AbortSignal.timeout(req.timeoutMs ?? 100_000),
      });
      // 본문을 받는 중에도 시간이 다 되거나 연결이 끊길 수 있다
      if (res.ok) data = await res.json();
    } catch (e) {
      if ((e as Error)?.name === "TimeoutError") throw new LlmError("timeout", String(e));
      lastError = new LlmError("network", String(e));
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      lastError = new LlmError(`http_${res.status}`, await res.text().catch(() => ""));
      if (attempt === 0) await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    if (!res.ok) throw new LlmError(`http_${res.status}`, await res.text().catch(() => ""));

    const withUsage = (e: LlmError) => {
      e.usage = data.usage ?? null;
      e.model = data.model ?? opts.model;
      return e;
    };
    if (data.stop_reason === "refusal") throw withUsage(new LlmError("refusal"));
    if (data.stop_reason === "max_tokens") throw withUsage(new LlmError("max_tokens"));
    // deno-lint-ignore no-explicit-any
    const text = (data.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw withUsage(new LlmError("invalid_json", text.slice(0, 200)));
    }
    return { json, model: data.model ?? opts.model, stopReason: data.stop_reason ?? null, usage: data.usage ?? null };
  }
  throw lastError instanceof Error ? lastError : new LlmError("unknown");
}

export const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: "null" }] });
