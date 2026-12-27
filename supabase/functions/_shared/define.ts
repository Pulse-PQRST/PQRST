// 직접 입력 → 뜻 하나 (low). 결과는 /confirm의 senses[].details로 그대로 돌아온다 (SenseDetails)
import { type CallClaude, WAITING_MS } from "./anthropic.ts";
import type { SenseDetails } from "./confirm.ts";
import { cleanGrammar, LEVELS } from "./prompts/common.ts";
import { cleanTags } from "./prompts/common.ts";
import * as p from "./prompts/define_v3.ts";
import { HttpError } from "./http.ts";
import { hasHangul } from "./text.ts";

export interface DefineRequest {
  expression: string;
  sentence: string | null;
  lang: string;
}

export interface DefineResult {
  expression: string;
  base_form: string | null;
  meaning: string;
  details: SenseDetails;
}

export function parseDefineRequest(body: unknown): DefineRequest {
  // deno-lint-ignore no-explicit-any
  const b = body as any;
  const expression = typeof b?.expression === "string" ? b.expression.trim().slice(0, 100) : "";
  if (!expression) throw new HttpError(400, "empty_expression");
  const lang = typeof b?.lang === "string" && /^[a-z]{2}$/.test(b.lang) ? b.lang : "";
  if (!lang) throw new HttpError(400, "invalid_lang");
  const sentence = typeof b?.sentence === "string" && b.sentence.trim() ? b.sentence.trim().slice(0, 500) : null;
  return { expression, sentence, lang };
}

export async function define(
  req: DefineRequest,
  ctx: { level: string; nativeLang: string; userId: string },
  claude: CallClaude,
  /** 사용자가 적은 뜻. 있으면 이 뜻의 읽기·문법·난이도를 채운다 */
  known: string | null = null,
): Promise<DefineResult> {
  // 한국어나 이모지는 학습할 외국어 표현이 아니다. 모델은 가끔 뜻을 지어 준다 (24/7 같은 숫자는 된다)
  if (hasHangul(req.expression) || !/[\p{L}\p{N}]/u.test(req.expression)) throw new HttpError(422, "no_meaning");
  const input: p.DefineInput = {
    targetLang: req.lang,
    nativeLang: ctx.nativeLang,
    level: ctx.level,
    expression: req.expression,
    sentence: req.sentence,
    meaning: known,
  };
  const res = await claude({
    system: p.buildSystem(input),
    content: [{ type: "text", text: p.buildUserText(input) }],
    schema: p.SCHEMA,
    effort: "low",
    maxTokens: 2000,
    timeoutMs: WAITING_MS,
    log: { fn: "define", userId: ctx.userId, promptVersion: p.PROMPT_VERSION },
  });
  // deno-lint-ignore no-explicit-any
  const j = res.json as any;
  const s = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const meaning = s(j?.meaning);
  if (!meaning) throw new HttpError(422, "no_meaning");
  const needsReading = req.lang === "ja" || req.lang === "zh";
  return {
    expression: req.expression,
    base_form: s(j?.base_form, 100),
    meaning,
    details: {
      reading: needsReading ? s(j?.reading, 100) : null,
      cefr: LEVELS.includes(j?.cefr) ? j.cefr : null,
      grammar: cleanGrammar(j?.grammar),
      tip: s(j?.tip),
      pos: s(j?.pos, 20),
      tags: cleanTags(j),
    },
  };
}
