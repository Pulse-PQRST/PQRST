// 직접 입력, 검토에서 고친 표현 → 뜻 하나 (low). 결과는 /confirm의 senses[].details로 그대로 돌아온다 (SenseDetails)
import { type CallClaude, WAITING_MS } from "./anthropic.ts";
import type { SenseDetails } from "./confirm.ts";
import { cleanGrammar, LEVELS } from "./prompts/common.ts";
import { cleanTags } from "./prompts/common.ts";
import * as p from "./prompts/define_v5.ts";
import { HttpError } from "./http.ts";
import { closeSpelling, hasHangul, respell, straightQuotes, writtenIn } from "./text.ts";

export interface DefineRequest {
  expression: string;
  sentence: string | null;
  lang: string;
  /** 사용자가 적은 뜻. 있으면 이 뜻의 읽기·문법·난이도를 채운다 */
  meaning: string | null;
  /** 검토에서 표현을 고쳤을 때, 고치기 전에 문장에서 뽑은 글자. 직접 입력이면 null */
  original: string | null;
}

export interface DefineResult {
  expression: string;
  base_form: string | null;
  meaning: string;
  details: SenseDetails;
  /** 검토에서 고친 표현과 같이 저장할 문장. 틀린 철자는 고쳐져 있고, 그 표현이 없는 문장이면 null. 직접 입력이면 없음 */
  sentence?: string | null;
}

export function parseDefineRequest(body: unknown): DefineRequest {
  // deno-lint-ignore no-explicit-any
  const b = body as any;
  const expression = typeof b?.expression === "string" ? b.expression.trim().slice(0, 100) : "";
  if (!expression) throw new HttpError(400, "empty_expression");
  const lang = typeof b?.lang === "string" && /^[a-z]{2}$/.test(b.lang) ? b.lang : "";
  if (!lang) throw new HttpError(400, "invalid_lang");
  const sentence = typeof b?.sentence === "string" && b.sentence.trim() ? b.sentence.trim().slice(0, 500) : null;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : null);
  return { expression, sentence, lang, meaning: text(b?.meaning), original: text(b?.original) };
}

/**
 * 검토에서 고친 표현이 문장 어디에 있는지. 표현·기본형·문장이 서로 맞아야 빈칸 문제와 형광이 나온다
 *   - 문장에 그대로 있으면 그 글자
 *   - 활용형이면(tener, 문장은 tuvieron) 문장은 두고 기본형만 바꾼다
 *   - 문장이 틀린 철자면(tubieron) 문장의 그 글자도 고친다
 *   - 문장에 없는 말이면 문장을 떼어 낸다 (직접 입력과 같다)
 */
export function placeInSentence(
  word: string,
  original: string,
  sentence: string | null,
  form: string | null,
): { expression: string; base_form: string | null; sentence: string | null } {
  const at = (expression: string, text: string | null) => ({
    expression,
    base_form: expression === word ? null : word,
    sentence: text,
  });
  if (!sentence || writtenIn(sentence, word)) return at(word, sentence);
  if (!form) return at(word, null);
  // 떨어져 있는 짝(不但…而且)은 문장에서 그대로 찾을 수 없다
  if (form.toLowerCase() === original.toLowerCase()) return at(original, sentence);
  if (writtenIn(sentence, form)) return at(form, sentence);
  const fixed = closeSpelling(original, form) ? respell(sentence, original, form) : null;
  return fixed === null ? at(word, null) : at(form, fixed);
}

export async function define(
  req: DefineRequest,
  ctx: { level: string; nativeLang: string; userId: string },
  claude: CallClaude,
): Promise<DefineResult> {
  // 한국어나 이모지는 학습할 외국어 표현이 아니다. 모델은 가끔 뜻을 지어 준다 (24/7 같은 숫자는 된다)
  if (hasHangul(req.expression) || !/[\p{L}\p{N}]/u.test(req.expression)) throw new HttpError(422, "no_meaning");
  const input: p.DefineInput = {
    targetLang: req.lang,
    nativeLang: ctx.nativeLang,
    level: ctx.level,
    expression: req.expression,
    sentence: req.sentence,
    meaning: req.meaning,
    original: req.original,
  };
  const res = await claude({
    system: p.buildSystem(input),
    content: [{ type: "text", text: p.buildUserText(input) }],
    schema: p.schemaFor(input),
    effort: "low",
    maxTokens: 2000,
    timeoutMs: WAITING_MS,
    log: { fn: "define", userId: ctx.userId, promptVersion: p.PROMPT_VERSION },
  });
  // deno-lint-ignore no-explicit-any
  const j = res.json as any;
  const s = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const meaning = req.meaning ?? s(j?.meaning);
  if (!meaning) throw new HttpError(422, "no_meaning");
  const needsReading = req.lang === "ja" || req.lang === "zh";
  const details: SenseDetails = {
    reading: needsReading ? s(j?.reading, 100) : null,
    cefr: LEVELS.includes(j?.cefr) ? j.cefr : null,
    grammar: cleanGrammar(j?.grammar),
    tip: s(j?.tip),
    pos: s(j?.pos, 20),
    tags: cleanTags(j),
  };
  if (req.original) {
    // 사용자가 고친 표현은 다시 고치지 않는다
    const form = straightQuotes(s(j?.in_sentence) ?? "") || null;
    return { ...placeInSentence(req.expression, req.original, req.sentence, form), meaning, details };
  }
  // 오타를 바로잡은 표현. 원문에 그대로 있는 글자는 고치지 않는다 (문맥에서 찾아 칠하고 빈칸을 만든다)
  const typed = req.expression;
  const kept = req.meaning !== null || !!req.sentence?.toLowerCase().includes(typed.toLowerCase());
  const expression = (kept ? null : s(j?.expression, 100)) ?? typed;
  const fixed = expression.toLowerCase() !== typed.toLowerCase();
  const said = s(j?.base_form, 100);
  const base = fixed && said === typed ? null : said; // 틀린 철자를 기본형이라고 할 때가 있다
  return {
    expression,
    // expression을 읽지 않는 옛 앱도 바른 철자를 기본형으로 보여 주게, 고쳤으면 기본형을 비우지 않는다
    base_form: base ?? (fixed ? expression : null),
    meaning,
    // 오타를 고치면 팁에 그 이야기만 적는다. 저장한 표현에는 필요 없는 말이다
    details: fixed ? { ...details, tip: null } : details,
  };
}
