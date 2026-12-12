// Anthropic Messages API 호출 (SDK 없이 fetch). 모델 claude-haiku-5-5 (CLAUDE.md)
//   - output_config.effort: 추출 high, 채점·보조 low
//   - output_config.format: JSON 스키마 → text 블록에 스키마대로 JSON이 온다
//   - Haiku 5.5는 thinking이 기본으로 켜져 있고 max_tokens에 포함된다 → max_tokens를 넉넉히

export const DEFAULT_MODEL = "claude-haiku-5-5";

export type Effort = "low" | "medium" | "high";

export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

export interface ClaudeRequest {
  system: string;
  content: ContentBlock[];
  schema: Record<string, unknown>;
  effort: Effort;
  maxTokens: number;
}

export interface ClaudeResult {
  json: unknown;
  model: string;
  stopReason: string | null;
  usage: unknown;
}

export class LlmError extends Error {
  constructor(readonly code: string, message?: string) {
    super(message ?? code);
  }
}

export type CallClaude = (req: ClaudeRequest) => Promise<ClaudeResult>;

/** 환경변수 ANTHROPIC_API_KEY(필수), ANTHROPIC_MODEL(선택) */
export function claudeFromEnv(fetchImpl: typeof fetch = fetch): CallClaude {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  const model = Deno.env.get("ANTHROPIC_MODEL") || DEFAULT_MODEL;
  return async (req) => {
    if (!key) throw new LlmError("missing_api_key", "ANTHROPIC_API_KEY가 없어요 (supabase secrets set)");
    return await callClaude(req, { key, model, fetchImpl });
  };
}

export async function callClaude(
  req: ClaudeRequest,
  opts: { key: string; model: string; fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<ClaudeResult> {
  const doFetch = opts.fetchImpl ?? fetch;
  const body = JSON.stringify({
    model: opts.model,
    max_tokens: req.maxTokens,
    system: req.system,
    messages: [{ role: "user", content: req.content }],
    output_config: { effort: req.effort, format: { type: "json_schema", schema: req.schema } },
  });

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await doFetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": opts.key,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
        },
        body,
        signal: AbortSignal.timeout(opts.timeoutMs ?? 100_000),
      });
    } catch (e) {
      lastError = new LlmError("network", String(e));
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      lastError = new LlmError(`http_${res.status}`, await res.text().catch(() => ""));
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    if (!res.ok) throw new LlmError(`http_${res.status}`, await res.text().catch(() => ""));

    // deno-lint-ignore no-explicit-any
    const data: any = await res.json();
    if (data.stop_reason === "refusal") throw new LlmError("refusal");
    if (data.stop_reason === "max_tokens") throw new LlmError("max_tokens");
    // deno-lint-ignore no-explicit-any
    const text = (data.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new LlmError("invalid_json", text.slice(0, 200));
    }
    return { json, model: data.model ?? opts.model, stopReason: data.stop_reason ?? null, usage: data.usage ?? null };
  }
  throw lastError instanceof Error ? lastError : new LlmError("unknown");
}

/** nullable 스키마 조각 */
export const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: "null" }] });
