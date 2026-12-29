// 직접 입력 → 뜻 하나 (low). 결과는 /confirm의 senses[].details로 그대로 돌아온다 (SenseDetails)
import { type CallClaude, WAITING_MS } from "./anthropic.ts";
import { MAX_READING, MAX_TEXT, type SenseDetails } from "./confirm.ts";
import { cleanGrammar, LEVELS, plainGloss } from "./prompts/common.ts";
import { cleanTags } from "./prompts/common.ts";
import * as p from "./prompts/define_v9.ts";
import { HttpError } from "./http.ts";
import { bareNoun, hasHangul } from "./text.ts";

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
  const expression = typeof b?.expression === "string" ? b.expression.trim().slice(0, MAX_TEXT) : "";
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
  const s = (v: unknown, max = MAX_TEXT) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  // 한국어 뜻에 외톨이 한자가 섞일 때가 있다 ('开 신경 쓰다')
  const said = s(j?.meaning);
  const meaning = said && known === null && hasHangul(said)
    ? s(said.replace(/(^|\s)\p{Script=Han}(?=\s|$)/gu, "$1"))
    : said;
  if (!meaning) throw new HttpError(422, "no_meaning");
  const needsReading = req.lang === "ja" || req.lang === "zh";
  // 오타를 바로잡은 표현. 원문에 그대로 있는 글자는 고치지 않는다 (문맥에서 찾아 칠하고 빈칸을 만든다)
  const typed = req.expression;
  const kept = known !== null || !!req.sentence?.toLowerCase().includes(typed.toLowerCase());
  const expression = (kept ? null : s(j?.expression)) ?? typed;
  const fixed = expression.toLowerCase() !== typed.toLowerCase();
  const listed = s(j?.base_form);
  const base = fixed && listed === typed ? null : listed; // 틀린 철자를 기본형이라고 할 때가 있다
  const grammar = cleanGrammar(j?.grammar, s(j?.reading, MAX_READING));
  // 관사까지 적은 명사(la mesa)는 관사를 떼고 저장한다. 그대로 두면 새 문장의 빈칸에 관사가 들어간다 (cerca de + el agua)
  const noun = known === null && j?.pos === "noun" ? bareNoun(req.lang, base ?? expression) : null;
  if (noun) grammar.article ??= noun.article;
  return {
    expression,
    // expression을 읽지 않는 옛 앱도 바른 철자를 기본형으로 보여 주게, 고쳤으면 기본형을 비우지 않는다
    base_form: noun?.word ?? base ?? (fixed ? expression : null),
    meaning: known === null ? plainGloss(meaning, s(j?.pos, 20), expression, base) : meaning,
    details: {
      reading: needsReading ? s(j?.reading, MAX_READING) : null,
      cefr: LEVELS.includes(j?.cefr) ? j.cefr : null,
      grammar,
      // 오타를 고치면 팁에 그 이야기만 적는다. 저장한 표현에는 필요 없는 말이다
      tip: fixed ? null : s(j?.tip),
      pos: s(j?.pos, 20),
      tags: cleanTags(j),
    },
  };
}
