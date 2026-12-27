// 후보의 뜻이 저장해 둔 뜻과 같은지 AI(match_v1, low)에게 묻는다. 분석(analyze.ts)과 저장(confirm.ts)이 같이 쓴다
import { type CallClaude, LlmError } from "./anthropic.ts";
import * as match from "./prompts/match_v1.ts";

export type { MatchItem } from "./prompts/match_v1.ts";

/** 답은 MatchItem.key → 같은 뜻의 id. AI를 부르지 못했으면 null (실패는 llm_calls에 남는다) */
export async function askSameSense(
  claude: CallClaude,
  items: match.MatchItem[],
  opts: { userId: string; captureId: string; timeoutMs?: number },
): Promise<{ json: unknown; found: Map<string, string> } | null> {
  const res = await claude({
    system: match.SYSTEM,
    content: [{ type: "text", text: match.buildUserText(items) }],
    schema: match.SCHEMA,
    effort: "low",
    maxTokens: 8000,
    ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}),
    log: { fn: "sense_match", promptVersion: match.PROMPT_VERSION, userId: opts.userId, captureId: opts.captureId },
  }).catch((e) => {
    if (e instanceof LlmError) return null;
    throw e;
  });
  if (!res) return null;
  const found = new Map<string, string>();
  // deno-lint-ignore no-explicit-any
  for (const r of ((res.json as any)?.matches ?? []) as { key: string; sense_id: string | null }[]) {
    const item = items.find((i) => i.key === r.key);
    if (item && r.sense_id && item.saved.some((s) => s.sense_id === r.sense_id)) found.set(r.key, r.sense_id);
  }
  return { json: res.json, found };
}
