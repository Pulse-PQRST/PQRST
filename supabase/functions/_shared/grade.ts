// 퀴즈 한 문제 채점 (F6) — 정답/오답 2단계, 악센트·띄어쓰기 차이는 정답 + 올바른 표기 표시
//   플래시카드: 사용자 자가 평가 그대로 (judged_by self)
//   빈칸: 규칙(looseKey) → 안 맞으면 Haiku low (judged_by llm)
//   작문: Haiku low (정답 여부 + 피드백 + 고친 문장). LLM 실패 시 정답 여부 없이(null) '어려움'으로 기록하고 모범 답안을 보인다 (judged_by rule)
//   정답 → Good(작문에서 힌트를 열었으면 Hard), 오답 → Again → ts-fsrs → apply_review. 풀고 나면 모자란 새 문장·다음 작문을 백그라운드로 만든다.
import type { SupabaseClient } from "@supabase/supabase-js";
import { type CallClaude, WAITING_MS } from "./anthropic.ts";
import { type CardRow, type Grade, Rating, review } from "./fsrs.ts";
import { kanjiFor, kanjiHead } from "./furigana.ts";
import {
  addsAccent,
  dropNeighbors,
  hasHan,
  hasHangul,
  kataToHira,
  looseKey,
  mostlyHangul,
  straightQuotes,
} from "./text.ts";
import { LANG_KO } from "./prompts/common.ts";
import * as accentsP from "./prompts/accents_v2.ts";
import * as gradeP from "./prompts/grade_v5.ts";
import { HttpError } from "./http.ts";

export type QuizType = "flashcard" | "cloze_saved" | "cloze_ai" | "compose_saved" | "compose_ai";

export interface GradeRequest {
  quiz_item_id: string;
  card_id: string;
  session_id: string | null;
  answer_text: string | null;
  self_rating: number | null;
  latency_ms: number | null;
  /** 작문에서 써야 할 표현(힌트)을 열어 봤는지. 옛 앱은 보내지 않는다 */
  hint_used: boolean;
  /** 문제를 낼 때마다 앱이 붙이는 번호. 같은 번호로 다시 오면 처음 결과를 돌려준다. 옛 앱은 null */
  request_id: string | null;
}

export interface QuizItemRow {
  id: string;
  type: QuizType;
  sense_id: string;
  prompt: Record<string, unknown>;
  accepted_answers: string[];
  model_answer: string | null;
}

export interface GradeContext {
  item: QuizItemRow;
  card: CardRow & { id: string; sense_id: string };
  expression: string;
  meaning: string;
  lang: string;
  /** 기본형의 읽기 (ja 가나 · zh 병음) — ja에서 가나로 맞힌 답에 한자 표기를 같이 보여줄 때 */
  reading?: string | null;
  /** 저장한 문장 작문에서 앱이 보여 준 번역 */
  translation?: string | null;
  userId?: string | null;
}

export interface Verdict {
  is_correct: boolean | null;
  rating: Grade;
  judged_by: "rule" | "llm" | "self";
  correct_answer: string | null;
  /** 악센트·대소문자·가나만 달랐을 때 보여줄 올바른 표기 */
  spelling_note: string | null;
  feedback: { text: string; corrected?: string } | null;
}

const UNGRADED_TEXT = "지금은 채점하지 못했어요. 모범 답안과 비교해 보세요. 곧 다시 나와요.";

/** 악센트를 채우는 호출은 없어도 채점할 수 있어서 짧게만 기다린다 */
const ACCENTS_MS = 6000;

const writeIn = (lang: string) => `${LANG_KO[lang] ?? "배우는 언어"}로 입력해 주세요.`;

const RATINGS: Grade[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];

export function parseGradeRequest(body: unknown): GradeRequest {
  // deno-lint-ignore no-explicit-any
  const b = body as any;
  const uuid = (v: unknown) => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
  if (!uuid(b?.quiz_item_id) || !uuid(b?.card_id)) throw new HttpError(400, "invalid_ids");
  return {
    quiz_item_id: b.quiz_item_id,
    card_id: b.card_id,
    session_id: uuid(b?.session_id) ? b.session_id : null,
    answer_text: typeof b?.answer_text === "string" ? b.answer_text.trim().slice(0, 500) : null,
    self_rating: Number.isInteger(b?.self_rating) ? b.self_rating : null,
    latency_ms: Number.isInteger(b?.latency_ms) && b.latency_ms >= 0 ? b.latency_ms : null,
    hint_used: b?.hint_used === true,
    request_id: uuid(b?.request_id) ? b.request_id : null,
  };
}

/**
 * 규칙 채점 — 악센트·대소문자·띄어쓰기·문장부호·전각/반각 무시
 *   ja: 가타카나 = 히라가나, accepted에 읽기(reading)가 들어 있으면 가나로 쓴 답도 정답
 *   es·fr: 악센트가 빠진 것만 봐준다. 정답에 없는 악센트를 더 쓰면 다른 말이라(hablo → habló) AI에 묻는다
 *   zh: 한자로 쓴 답만 정답. 병음 답·accepted 안의 병음(옛 문제에 남은 읽기)은 보지 않음
 *       표현에 한자가 없으면(KTV, yyds) 그대로 맞춰 본다
 */
export function ruleMatch(
  answer: string,
  accepted: string[],
  lang?: string,
  /** 모범 답안. 없으면 첫 정답 */
  model?: string | null,
): { ok: boolean; exact: boolean; match: string | null } {
  const a = looseKey(answer);
  if (!a) return { ok: false, exact: false, match: null };
  const pool = needsHan(model ?? accepted[0], lang) ? accepted.filter(hasHan) : accepted;
  const accents = accentsP.ACCENT_LANGS.includes(lang ?? "");
  const hit = pool.find((x) => looseKey(x) === a && !(accents && addsAccent(answer, x))) ?? null;
  return { ok: !!hit, exact: !!hit && sameSpelling(hit, answer), match: hit };
}

/** 표기가 같은지 볼 때. iPhone 키보드는 둥근 아포스트로피(l’eau)를 넣는다 */
const spelled = (x: string) => straightQuotes(x.normalize("NFC").trim());

/** 답 끝에 문장부호만 더 쓴 것은 표기가 다른 게 아니다 (お先に失礼します。, iPhone은 스페이스를 두 번 누르면 마침표를 넣는다) */
const sameSpelling = (right: string, answer: string) =>
  [spelled(answer), spelled(answer).replace(/[\s.,!?…。．、，！？]+$/, "")].includes(spelled(right));

/** 한자로 써야 하는 중국어 문제인지. 모범 답안으로 정한다 (yyds의 다른 정답에 한자가 섞일 수 있다) */
const needsHan = (model: string | null | undefined, lang?: string) => lang === "zh" && !!model && hasHan(model);

/** 중국어를 병음으로, 일본어를 로마자로만 쓴 답이면 그 언어의 글자로 쓰라는 말. 대문자뿐인 약어(PC, SNS)와 원래 로마자인 표현은 아니다 */
function wrongScript(right: string | null, answer: string, lang: string): string | null {
  if (needsHan(right, lang)) return hasHan(answer) ? null : "한자로 입력해 주세요.";
  if (lang !== "ja" || !right || !JA_SCRIPT.test(right) || JA_SCRIPT.test(answer)) return null;
  return /\p{Script=Latin}/u.test(answer) && answer !== answer.toUpperCase()
    ? "히라가나나 한자로 입력해 주세요."
    : null;
}
const JA_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** 탁점·반탁점을 뗀 글자 (が → か) */
const undotted = (s: string) => s.normalize("NFD").replace(/[\u3099\u309a]/g, "");

/**
 * AI가 맞다고 한 가나 답을 연습하는 표현의 한자로 (たべました → 食べました). 탁점만 틀렸으면(がんばる에 かんばった) typo.
 * 끝의 所(しょ·じょ)와 階(かい·がい)는 두 가지로 읽는 말이 많아 틀렸다고 보지 않는다. 표현의 활용형이 아니면 null
 */
function kanjiOf(ctx: GradeContext, answer: string): { spelling: string; typo: boolean } | null {
  const head = ctx.lang === "ja" && ctx.reading && !hasHan(answer) ? kanjiHead(ctx.expression, ctx.reading) : null;
  if (!head) return null;
  const kana = kataToHira(answer.normalize("NFKC").trim());
  const typed = kana.slice(0, head.reading.length);
  if (undotted(typed) !== undotted(head.reading)) return null;
  const either = /[所階]$/u.test(head.text) && typed.slice(0, -2) === head.reading.slice(0, -2);
  return { spelling: head.text + kana.slice(head.reading.length), typo: typed !== head.reading && !either };
}

/**
 * AI에 물을 답. 빈칸 옆 글자를 가장 많이 뗀 것이지만, 앞 조사와 첫 글자가 우연히 같은 것은 떼지 않는다
 * (父に___ + にている). 뗀 나머지가 한자나 표현의 읽기로 시작하면 조사를 같이 쓴 것이다
 */
function answerToAsk(ctx: GradeContext, answer: string, cut: string[]): string {
  const typed = cut.at(-1) ?? answer;
  const extra = answer.normalize("NFKC").trim();
  if (ctx.lang !== "ja" || !extra.endsWith(typed) || extra.length - typed.length !== 1) return typed;
  const head = ctx.reading
    ? kanjiHead(ctx.expression, ctx.reading)?.reading ?? kataToHira(ctx.reading).slice(0, 1)
    : "";
  const starts = (s: string) => !!head && kataToHira(s).startsWith(head);
  return extra[0] === "を" || hasHan(typed[0]) || (starts(typed) && !starts(extra)) ? typed : answer;
}

/** 동사나 了·过 바로 뒤에서는 양사 앞의 一를 뺄 수 있다 (带把伞, 买了本书). 只有一个人처럼 '하나'가 중요한 자리는 넣지 않는다 */
const BEFORE_MEASURE = /(?:[了过带买要喝吃拿给找借送写做穿换]|(?<![只没仅])有)$/u;
const MEASURES = /^一([个把本杯张件条只家位瓶碗块份辆双封首部])$/u;
function dropsYi(lang: string, sentence: string, answer: string, accepted: string[]): string | null {
  const [before, after] = sentence.split("___");
  if (lang !== "zh" || !BEFORE_MEASURE.test(before.trim()) || !/^\s*\p{Script=Han}/u.test(after ?? "")) return null;
  return accepted.find((x) => x.trim().match(MEASURES)?.[1] === answer.trim()) ?? null;
}

/** 프랑스어 명령문 Ne ___ pas에서 tu의 -er 동사와 aller는 s를 쓰지 않는다 (ne t'en va pas). AI는 가끔 t'en vas도 맞다고 한다 */
const extraS = (lang: string, sentence: string, answer: string, accepted: string[]) =>
  lang === "fr" && /(?:^|[.!?…,:«]\s*)(?:ne\s+|n['’])___\s*(?:pas|plus|jamais|rien)(?!\p{L})/iu.test(sentence) &&
  accepted.some((x) => /[ae]$/i.test(x.trim()) && looseKey(answer) === looseKey(x.trim() + "s"));

export async function judge(ctx: GradeContext, req: GradeRequest, claude: CallClaude | null): Promise<Verdict> {
  if (ctx.item.type === "flashcard") return judgeFlashcard(req);
  const answer = req.answer_text ?? "";
  if (!answer) return wrong(ctx.item); // '모르겠어요'
  if (ctx.item.type === "cloze_saved" || ctx.item.type === "cloze_ai") return await judgeCloze(ctx, answer, claude);
  return await judgeCompose(ctx, answer, req.hint_used, claude);
}

const modelAnswer = (item: QuizItemRow) => item.model_answer ?? item.accepted_answers[0] ?? null;

const wrong = (item: QuizItemRow): Verdict => ({
  is_correct: false,
  rating: Rating.Again,
  judged_by: "rule",
  correct_answer: modelAnswer(item),
  spelling_note: null,
  feedback: null,
});

function judgeFlashcard(req: GradeRequest): Verdict {
  const r = req.self_rating;
  if (r == null || r < 1 || r > 4) throw new HttpError(400, "self_rating_required");
  return {
    is_correct: null,
    rating: RATINGS[r - 1],
    judged_by: "self",
    correct_answer: null,
    spelling_note: null,
    feedback: null,
  };
}

/** 규칙으로 맞으면 그대로, 아니면 AI에 묻는다. AI가 없거나 실패하면 오답 */
async function judgeCloze(ctx: GradeContext, answer: string, claude: CallClaude | null): Promise<Verdict> {
  const { item } = ctx;
  const no = wrong(item);
  // 뜻을 한국어로 적은 답. AI에 물으면 뜻이 맞다고 정답을 준다
  if (ctx.lang !== "ko" && hasHangul(answer)) {
    return { ...no, feedback: { text: writeIn(ctx.lang) } };
  }
  const sentence = String(item.prompt.sentence ?? "");
  const match = (a: string) => ruleMatch(a, item.accepted_answers, ctx.lang, item.model_answer);
  const first = match(answer);
  // 빈칸 옆 글자까지 쓴 답 (会議を___に → えんかつに)
  const cut = first.ok ? [] : dropNeighbors(sentence, answer);
  const trimmed = cut.map(match).find((x) => x.ok);
  const m = trimmed ?? first;
  if (m.ok) {
    // 가나로 맞혔으면 한자 표기를 같이 보여줌: "乗り換えて (のりかえて)"
    const kanji = ctx.lang === "ja" && ctx.reading && m.match && !hasHan(m.match)
      ? kanjiFor(m.match, item.accepted_answers, ctx.expression, ctx.reading)
      : null;
    return {
      ...no,
      is_correct: true,
      rating: Rating.Good,
      correct_answer: kanji ?? m.match,
      spelling_note: kanji ? `${kanji} (${m.match})` : m.exact ? null : m.match,
    };
  }
  const yi = dropsYi(ctx.lang, sentence, answer, item.accepted_answers);
  if (yi) return { ...no, is_correct: true, rating: Rating.Good, correct_answer: yi, spelling_note: yi };
  if (extraS(ctx.lang, sentence, answer, item.accepted_answers)) {
    return { ...no, feedback: { text: "tu에게 하는 명령문에서는 동사 끝에 s를 쓰지 않아요." } };
  }
  // 병음·로마자로 쓴 답은 AI에 묻지 않고 오답 + 정답
  const script = wrongScript(modelAnswer(item), answer, ctx.lang);
  if (script) return { ...no, feedback: { text: script } };
  if (!claude) return no;
  // 앱이 빈칸 문장 아래에 보여 주는 번역
  const translation = typeof item.prompt.translation === "string" ? item.prompt.translation : null;
  const ask = (a: string) =>
    askJudge(ctx, claude, { kind: "cloze", prompt: sentence, translation, accepted: item.accepted_answers, answer: a });
  const typed = answerToAsk(ctx, answer, cut);
  let asked = await withAccents(ctx, claude, sentence, typed, translation);
  try {
    let j = await ask(asked);
    // 악센트를 채운 말이 틀렸으면 쓴 그대로 한 번 더 본다. 쓰지 않은 말로 틀렸다고 하지 않게 (cuando를 cuándo로)
    if (asked !== typed && !gradeP.isCorrect("cloze", j)) j = await ask(asked = typed);
    const kanji = j?.same_expression === true ? kanjiOf(ctx, asked) : null;
    if (kanji?.typo && gradeP.isCorrect("cloze", j)) {
      return { ...no, judged_by: "llm", feedback: { text: "탁점(゛)이나 반탁점(゜)을 다시 확인해 주세요." } };
    }
    const ok = gradeP.isCorrect("cloze", j);
    // 뜻이 같은 다른 말로 맞힌 답. 정답이지만 연습하는 표현을 떠올린 것은 아니라서 조금 일찍 다시 낸다 (작문의 힌트와 같다)
    const other = ok && j.same_expression === false;
    const feedback = other ? `원래 표현: ${modelAnswer(item)}` : ok ? "" : String(j?.feedback ?? "");
    // 틀렸다면서 정답으로 그 답을 다시 적었으면 설명도 거꾸로다 ('me가 맞아요'). 설명은 빼고 정답만 보인다
    const confused = !ok && looseKey(String(j?.correct_answer ?? "")) === looseKey(asked);
    return {
      ...no,
      is_correct: ok,
      rating: !ok ? Rating.Again : other ? Rating.Hard : Rating.Good,
      judged_by: "llm",
      spelling_note: !ok ? null : kanji ? `${kanji.spelling} (${asked})` : asked !== typed ? asked : null,
      feedback: feedback && !confused ? { text: feedback } : null,
    };
  } catch {
    return no;
  }
}

/** 빠진 악센트를 채운 답. 악센트는 틀려도 봐주므로 채운 답으로 채점한다. 악센트 말고 다른 것까지 바뀌었거나 실패하면 쓴 그대로 */
async function withAccents(
  ctx: GradeContext,
  claude: CallClaude,
  sentence: string,
  answer: string,
  translation: string | null,
): Promise<string> {
  if (!accentsP.ACCENT_LANGS.includes(ctx.lang)) return answer;
  try {
    const res = await claude({
      system: accentsP.buildSystem(ctx.lang),
      content: [{ type: "text", text: accentsP.buildUserText(sentence, answer, translation) }],
      schema: accentsP.SCHEMA,
      effort: "low",
      maxTokens: 1000,
      timeoutMs: ACCENTS_MS,
      log: { fn: "grade", userId: ctx.userId ?? null, promptVersion: accentsP.PROMPT_VERSION },
    });
    // deno-lint-ignore no-explicit-any
    const out = String((res.json as any)?.accented ?? "").trim();
    return looseKey(out) === looseKey(answer) && !sameSpelling(out, answer) ? out : answer;
  } catch {
    return answer;
  }
}

/** AI가 없거나 실패하면 맞았는지 알 수 없다. 글자로 짐작하지 않고 조금 일찍 다시 낸다 */
async function judgeCompose(
  ctx: GradeContext,
  answer: string,
  hintUsed: boolean,
  claude: CallClaude | null,
): Promise<Verdict> {
  const { item } = ctx;
  const ungraded: Verdict = {
    ...wrong(item),
    is_correct: null,
    rating: Rating.Hard,
    feedback: { text: UNGRADED_TEXT },
  };
  if (ctx.lang !== "ko" && mostlyHangul(answer)) return { ...wrong(item), feedback: { text: writeIn(ctx.lang) } };
  const script = wrongScript(ctx.expression, answer, ctx.lang);
  if (script) return { ...wrong(item), feedback: { text: script } };
  if (!claude) return ungraded;
  try {
    const j = await askJudge(ctx, claude, {
      kind: "compose",
      prompt: String(item.prompt.instruction ?? ""),
      // 저장한 문장 작문은 저장할 때의 뜻이 문제 글에 들어 있어서, 번역이 없으면 지금 뜻으로 다시 쓴다
      ...(item.type === "compose_saved" &&
        { prompt: `Write any sentence with "${ctx.expression}" (${ctx.meaning}).`, translation: ctx.translation }),
      accepted: [],
      answer,
    });
    const ok = gradeP.isCorrect("compose", j);
    return {
      is_correct: ok,
      // 힌트를 보고 쓴 작문은 표현을 떠올린 것이 아니라서 조금 일찍 다시 낸다
      rating: !ok ? Rating.Again : hintUsed ? Rating.Hard : Rating.Good,
      judged_by: "llm",
      correct_answer: item.model_answer,
      spelling_note: null,
      feedback: {
        text: gradeP.composeFeedback(j, answer, ctx),
        corrected: typeof j?.corrected === "string" ? j.corrected : undefined,
      },
    };
  } catch {
    return ungraded;
  }
}

async function askJudge(
  ctx: GradeContext,
  claude: CallClaude,
  question: Pick<gradeP.GradeInput, "kind" | "prompt" | "translation" | "accepted" | "answer">,
) {
  const input: gradeP.GradeInput = {
    ...question,
    targetLang: ctx.lang,
    expression: ctx.expression,
    meaning: ctx.meaning,
    modelAnswer: ctx.item.model_answer,
  };
  const res = await claude({
    system: gradeP.buildSystem(input),
    content: [{ type: "text", text: gradeP.buildUserText(input) }],
    schema: input.kind === "cloze" ? gradeP.CLOZE_SCHEMA : gradeP.composeSchema(input),
    effort: "low",
    maxTokens: input.kind === "cloze" ? 2000 : 3000,
    timeoutMs: WAITING_MS,
    log: { fn: "grade", userId: ctx.userId ?? null, promptVersion: gradeP.PROMPT_VERSION },
  });
  // deno-lint-ignore no-explicit-any
  return res.json as any;
}

// --- DB ---
export async function loadContext(admin: SupabaseClient, userId: string, req: GradeRequest): Promise<GradeContext> {
  const { data: item, error } = await admin.from("quiz_items")
    .select("id, type, sense_id, prompt, accepted_answers, model_answer, status, contexts(sentence, translation)")
    .eq("id", req.quiz_item_id).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!item) throw new HttpError(404, "quiz_item_not_found");
  const { data: card, error: e2 } = await admin.from("cards")
    .select(
      "id, sense_id, due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review",
    )
    .eq("id", req.card_id).eq("user_id", userId).maybeSingle();
  if (e2) throw e2;
  if (!card || card.sense_id !== item.sense_id) throw new HttpError(404, "card_not_found");
  const { data: sense, error: e3 } = await admin.from("senses")
    .select("meaning, reading, deleted_at, expressions(text, base_form, lang)").eq("id", item.sense_id).single();
  if (e3) throw e3;
  // 푸는 사이 다른 기기에서 지웠다. 문제의 내용이 비어 있어 채점할 수 없고, 적은 답도 남기지 않는다
  if (sense.deleted_at) throw new HttpError(404, "sense_deleted");
  if (req.session_id) {
    // 앱이 보낸 번호라서 내 학습인지 확인한다. 아니면 학습 없이 기록한다
    const { data: mine, error: e4 } = await admin.from("quiz_sessions").select("id")
      .eq("id", req.session_id).eq("user_id", userId).maybeSingle();
    if (e4) throw e4;
    if (!mine) req.session_id = null;
  }
  // deno-lint-ignore no-explicit-any
  const ex = (sense as any).expressions;
  // 앱이 번역을 보여 주는 조건과 같다 (lib/quiz.ts composeTranslation)
  const shown = item.contexts as unknown as { sentence: string | null; translation: string | null } | null;
  const translation = item.type === "compose_saved" && shown?.sentence && shown.sentence === item.prompt?.context
    ? shown.translation
    : null;
  return {
    item: item as QuizItemRow,
    card: card as GradeContext["card"],
    expression: ex.base_form ?? ex.text,
    meaning: sense.meaning,
    lang: ex.lang,
    reading: (sense as { reading?: string | null }).reading ?? null,
    translation,
    userId,
  };
}

/** 앱에 돌려주는 값. review_logs.result에도 그대로 남긴다 */
export interface GradeResponse extends Verdict {
  next_due: string;
  /** 이미 처리한 요청이면 그때 낸 답 (빈칸·작문) */
  graded_answer?: string;
}

/** 이미 처리한 요청이면 그때 돌려준 값 */
export async function findGraded(
  admin: SupabaseClient,
  userId: string,
  req: GradeRequest,
): Promise<GradeResponse | null> {
  if (!req.request_id) return null;
  const { data, error } = await admin.from("review_logs").select("result, answer_text")
    .eq("user_id", userId).eq("request_id", req.request_id).maybeSingle();
  if (error) throw error;
  const first = data?.result as GradeResponse | undefined;
  if (!first) return null;
  // 고쳐 낸 답이 아니라 이 답으로 채점했다는 것을 앱이 보여 준다. 플래시카드는 답이 없다
  return typeof data?.answer_text === "string" ? { ...first, graded_answer: data.answer_text } : first;
}

/** 학습 단계 카드가 앞선 날에도, 이번에도 '어려움'인지 (fsrs.ts review의 graduate) */
async function hardAgain(admin: SupabaseClient, ctx: GradeContext, req: GradeRequest, v: Verdict): Promise<boolean> {
  if (v.rating !== Rating.Hard || (ctx.card.state !== 1 && ctx.card.state !== 3) || !req.session_id) return false;
  const session = await admin.from("quiz_sessions").select("local_date").eq("id", req.session_id).maybeSingle();
  if (session.error) throw session.error;
  if (!session.data) return false;
  // 오늘 '오늘 다시'를 먼저 눌렀어도 앞선 날의 마지막 평가와 비교한다
  const last = await admin.from("review_logs").select("rating, quiz_sessions!inner(local_date)").eq(
    "card_id",
    ctx.card.id,
  )
    .lt("quiz_sessions.local_date", session.data.local_date)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (last.error) throw last.error;
  return last.data?.rating === Rating.Hard;
}

export async function applyVerdict(
  admin: SupabaseClient,
  userId: string,
  ctx: GradeContext,
  req: GradeRequest,
  v: Verdict,
  now = new Date(),
): Promise<{ result: GradeResponse; repeated: boolean }> {
  const r = review(ctx.card, v.rating, now, await hardAgain(admin, ctx, req, v));
  const result: GradeResponse = { ...v, next_due: r.card.due };
  const logId = crypto.randomUUID();
  const { data, error } = await admin.rpc("apply_review", {
    p_user_id: userId,
    p_payload: {
      card_id: ctx.card.id,
      quiz_item_id: ctx.item.id,
      session_id: req.session_id,
      rating: v.rating,
      is_correct: v.is_correct,
      judged_by: v.judged_by,
      // 빈칸·작문 답 원문 (MVP 기간 한정), 플래시카드는 null
      answer_text: ctx.item.type === "flashcard" ? null : req.answer_text,
      feedback: v.feedback,
      fsrs_log: r.log,
      latency_ms: req.latency_ms,
      card: r.card,
      request_id: req.request_id,
      log_id: logId,
      result,
    },
  });
  if (error) throw error;
  // 채점하는 사이 같은 요청이 먼저 기록됐으면 그 결과로
  const first = req.request_id && data !== logId ? await findGraded(admin, userId, req) : null;
  return first ? { result: first, repeated: true } : { result, repeated: false };
}
