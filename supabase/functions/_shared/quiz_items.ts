// 새 문장 문제: 뜻마다 빈칸(cloze_ai) 5개 + 작문(compose_ai) 1개를 Haiku(low)로 만든다
//   - 저장·뜻 추가 뒤 백그라운드로 한 번 (generateSentences)
//   - 5개가 안 되는 뜻은 문제를 풀 때 /grade가 채운다 (전에 저장한 표현, 생성이 실패한 뜻)
//   - 일본어는 같은 호출에서 요미가나도 받아 새 문장과 저장한 문장의 문제(prompt.furigana)에 붙인다
//   - 번역에서 정답에 해당하는 자리도 같은 호출에서 받아 빈칸 문제(prompt.translation_marks)에 붙인다. 앱이 굵게 보여 준다
//   - 태그 제안 없이 저장된 새 표현이면 기본 태그도 같은 호출에서 받아 붙인다 (apply_auto_tags). 표현마다 한 번뿐이다
//   언제 새 문장을 내는지는 DB가 정한다 (pick_quiz_item). 실패해도 a·b·d는 저장 때 이미 있다
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallClaude } from "./anthropic.ts";
import { blankFurigana, type FuriganaPart } from "./furigana.ts";
import { acceptedWithReading, hasHan, straightQuotes } from "./text.ts";
import { must } from "./db.ts";
import * as nextP from "./prompts/next_item_v2.ts";
import * as qi from "./prompts/quiz_items_v10.ts";
import { loadLearner } from "./learner.ts";

/** 뜻마다 갖고 있을 새 문장 수 */
export const SENTENCES_PER_SENSE = 5;
/** 한 번에 보내는 뜻 수 (출력 길이 제한) — 넘으면 나눠서 동시에 호출 */
const CHUNK = 4;

export interface SenseForItems {
  sense_id: string;
  expression_id: string;
  expression: string; // 기본형 우선
  meaning: string;
  reading: string | null;
  /** 저장한 문장 + 전에 만든 문장 */
  previous: string[];
  /** 요미가나를 붙일 저장한 문장. 일본어가 아니거나 한자가 없으면 null */
  saved: string | null;
  /** 저장한 문장 빈칸 문제의 번역. 없으면 null */
  savedTranslation: string | null;
  /** 지금까지 만든 새 문장 수 (prompt.n을 이어 붙임) */
  made: number;
  /** 더 만들 수 */
  need: number;
  /** 작문 문제가 하나도 없음 */
  needCompose: boolean;
  /** 자동 태그를 아직 안 붙인 표현 */
  needTags: boolean;
}

export interface AiItemRow {
  sense_id: string;
  type: "cloze_ai" | "compose_ai";
  prompt: Record<string, unknown>;
  accepted_answers: string[];
  model_answer: string;
}

/** 플래시카드에 나오는 저장한 문장 = 가장 최근 것 (today_quiz와 같은 규칙) */
export function savedSentence(contexts: { sentence: string | null; saved_at: string }[] | null): string | null {
  return (contexts ?? []).filter((c) => c.sentence)
    .sort((a, b) => Date.parse(b.saved_at) - Date.parse(a.saved_at))[0]?.sentence ?? null;
}

/** 표현마다 붙일 기본 태그. 뜻이 여럿이면 주제는 먼저 나온 하나만. AI가 답하지 않은 표현은 뺀다 */
export function autoTags(senses: SenseForItems[], out: qi.QuizItemsOut[]): { expression_id: string; keys: string[] }[] {
  const byExpression = new Map<string, string[]>();
  for (const o of out) {
    const s = senses[Number(o.key.slice(1))];
    if (!s?.needTags || !o.tags) continue;
    const all = [...(byExpression.get(s.expression_id) ?? []), ...o.tags];
    const topic = all.find((k) => k !== "slang");
    byExpression.set(s.expression_id, [...(topic ? [topic] : []), ...(all.includes("slang") ? ["slang"] : [])]);
  }
  return [...byExpression].map(([expression_id, keys]) => ({ expression_id, keys }));
}

/** "사용할 단어는 앱에 따로 표시됩니다."처럼 프롬프트의 말을 옮긴 문장 */
const ABOUT_THE_APP = /따로 (?:표시|안내|보여|나오|나옵|제공)/;

/** "'发现'을 쓰세요.", "스페인어로 써 보세요."처럼 시키는 문장 */
const TELLS_TO_WRITE =
  /(?:쓰|써 ?보|써 ?주|적으|적어 ?보|말하|말해 ?보|답하|표현하|표현해 ?보|사용하|사용해 ?보|이용하|넣으|넣어 ?보|만드|만들어 ?보)(?:세요|시오|십시오)[.!]?$/;

/**
 * 작문의 상황 설명만 남긴다. 프롬프트에서 막아도 가끔 "'发现'을 쓰세요."를 덧붙이는데, 앱이 표현을 가려서 "'___'을 쓰세요."로 보인다.
 * 남는 문장이 없으면("…상황을 한 문장 써 보세요") 그대로 둔다
 */
export function situationOnly(prompt: string, expression: string): string {
  const plain = (s: string) => straightQuotes(s.normalize("NFC")).toLowerCase();
  const kept = prompt.trim().split(/(?<=[.!?])\s+/)
    .filter((s) => !plain(s).includes(plain(expression)) && !TELLS_TO_WRITE.test(s) && !ABOUT_THE_APP.test(s));
  return kept.join(" ") || prompt.trim();
}

const composeRow = (
  s: { sense_id: string; expression: string; meaning: string },
  made: { prompt: string; model_answer: string },
): AiItemRow => ({
  sense_id: s.sense_id,
  type: "compose_ai",
  prompt: { instruction: situationOnly(made.prompt, s.expression), hint: `${s.expression} — ${s.meaning}` },
  accepted_answers: [],
  model_answer: made.model_answer,
});

/** LLM 출력 → quiz_items 행 */
export function buildAiRows(senses: SenseForItems[], out: qi.QuizItemsOut[]): AiItemRow[] {
  const rows: AiItemRow[] = [];
  for (const o of out) {
    const s = senses[Number(o.key.slice(1))];
    if (!s) continue;
    o.clozes.forEach((c, i) => {
      const furigana = blankFurigana(c.furigana, c.sentence);
      rows.push({
        sense_id: s.sense_id,
        type: "cloze_ai",
        prompt: {
          sentence: c.sentence,
          translation: c.translation,
          ...(c.translation_marks ? { translation_marks: c.translation_marks } : {}),
          hint: s.meaning,
          n: s.made + i,
          ...(furigana ? { furigana } : {}),
        },
        accepted_answers: [
          ...acceptedWithReading(c.answer, [s.expression], s.reading), // 읽기는 기본형의 것
          ...c.accepted_answers,
        ],
        model_answer: c.answer,
      });
    });
    if (o.compose && s.needCompose) {
      rows.push(composeRow(s, o.compose));
    }
  }
  return rows;
}

/**
 * AI를 기다리는 사이 다른 요청이 먼저 채웠거나(저장 직후 바로 풀 때) 뜻이 바뀌었을 수 있다. 넣기 직전에 다시 본다.
 * 모자란 만큼만 남기고, 뜻이 바뀐 것은 뺀다 (바꾼 쪽이 새로 만든다)
 */
async function stillNeeded(
  admin: SupabaseClient,
  part: SenseForItems[],
  out: qi.QuizItemsOut[],
): Promise<qi.QuizItemsOut[]> {
  const { data, error } = await admin.from("senses").select("id, meaning, quiz_items(type, status)")
    .in("id", part.map((s) => s.sense_id)).is("deleted_at", null);
  if (error) throw error;
  // deno-lint-ignore no-explicit-any
  const now = new Map(((data ?? []) as any[]).map((r) => [r.id, r]));
  return out.flatMap((o) => {
    const s = part[Number(o.key.slice(1))];
    const r = s && now.get(s.sense_id);
    if (!r || r.meaning !== s.meaning) return [];
    const items = r.quiz_items as { type: string; status: string }[];
    const ready = items.filter((q) => q.type === "cloze_ai" && q.status === "ready").length;
    const composed = items.some((q) => q.type === "compose_ai" && q.status !== "retired");
    return [{
      ...o,
      clozes: o.clozes.slice(0, Math.max(0, SENTENCES_PER_SENSE - ready)),
      compose: composed ? null : o.compose,
    }];
  });
}

type Prompt = Record<string, unknown>;

/** 읽어 온 뜻과, 새 문장을 만든 뒤 고칠 문제 */
interface SenseWork extends SenseForItems {
  flashcard: { id: string; prompt: Prompt } | null;
  savedClozes: { id: string; prompt: Prompt }[];
}

/** 뜻마다 새 문장이 5개가 되게 채운다. 이미 5개면 아무것도 안 함 */
export async function generateSentences(
  admin: SupabaseClient,
  userId: string,
  senseIds: string[],
  claude: CallClaude,
): Promise<void> {
  if (!senseIds.length) return;
  const { lang, senses } = await loadSenses(admin, userId, senseIds);
  if (!senses.length) return;
  const learner = { ...(await loadLearner(admin, userId, lang)), userId, lang };

  const fill = async (part: SenseWork[]) => {
    const made = await requestItems(claude, learner, part);
    const out = await stillNeeded(admin, part, made.items);
    await saveNewItems(admin, userId, part, out);
    await patchExistingPrompts(admin, part, out, made.readings);
  };
  const parts: SenseWork[][] = [];
  for (let i = 0; i < senses.length; i += CHUNK) parts.push(senses.slice(i, i + CHUNK));
  // 하나가 실패해도 나머지는 끝까지 넣는다
  const failed = (await Promise.allSettled(parts.map(fill))).find((r) => r.status === "rejected");
  if (failed) throw failed.reason;
}

/** 새 문장이 모자란 뜻. 한 번에 한 언어만 만들어서 첫 뜻과 언어가 다른 것은 뺀다 */
async function loadSenses(
  admin: SupabaseClient,
  userId: string,
  senseIds: string[],
): Promise<{ lang: string; senses: SenseWork[] }> {
  const rows = (must(
    await admin.from("senses")
      .select(
        "id, meaning, reading, expressions(id, text, base_form, lang, auto_tagged_at), contexts(sentence, saved_at), quiz_items(id, type, status, prompt, model_answer)",
      )
      .eq("user_id", userId).in("id", senseIds).is("deleted_at", null),
    // deno-lint-ignore no-explicit-any
  ) ?? []) as any[];
  const lang: string = rows[0]?.expressions?.lang;
  const senses = rows.filter((r) => r.expressions?.lang === lang).map((r) => toWork(r, lang)).filter((s) => s.need > 0);
  return { lang, senses };
}

// deno-lint-ignore no-explicit-any
function toWork(r: any, lang: string): SenseWork {
  // deno-lint-ignore no-explicit-any
  const items = (r.quiz_items ?? []) as any[];
  const clozes = items.filter((q) => q.type === "cloze_ai");
  const savedClozes = items.filter((q) => q.type === "cloze_saved");
  const saved = lang === "ja" ? savedSentence(r.contexts) : null;
  return {
    sense_id: r.id,
    expression_id: r.expressions.id,
    expression: r.expressions.base_form ?? r.expressions.text,
    meaning: r.meaning,
    reading: r.reading ?? null,
    previous: [
      // deno-lint-ignore no-explicit-any
      ...new Set<string>((r.contexts ?? []).map((c: any) => c.sentence).filter(Boolean)),
      ...clozes.map((q) => qi.filled({ sentence: String(q.prompt?.sentence ?? ""), answer: q.model_answer ?? "" })),
    ].slice(0, 12),
    saved: saved && hasHan(saved) ? saved : null,
    savedTranslation: savedClozes.map((q) => q.prompt?.translation).find((x) => typeof x === "string" && x.trim()) ??
      null,
    made: clozes.length,
    need: SENTENCES_PER_SENSE - clozes.filter((q) => q.status === "ready").length,
    needCompose: !items.some((q) => q.type === "compose_ai" && q.status !== "retired"),
    needTags: !r.expressions.auto_tagged_at,
    flashcard: items.find((q) => q.type === "flashcard") ?? null,
    savedClozes,
  };
}

interface Learner {
  userId: string;
  lang: string;
  level: string;
  nativeLang: string;
}

/** 새 문장·작문·태그(items)와 저장한 문장의 요미가나(readings, 문장 → 요미가나)를 한 번에 받는다 */
async function requestItems(claude: CallClaude, learner: Learner, part: SenseForItems[]) {
  // 한 문장에서 표현을 여러 개 저장하면 문장은 한 번만 보낸다
  const saved = [...new Set(part.map((s) => s.saved).filter((s) => s !== null))];
  const input: qi.QuizItemsInput = {
    targetLang: learner.lang,
    nativeLang: learner.nativeLang,
    level: learner.level,
    compose: part.some((s) => s.needCompose),
    tags: part.some((s) => s.needTags),
    senses: part.map((s, k) => ({
      key: `s${k}`,
      expression: s.expression,
      meaning: s.meaning,
      reading: s.reading,
      count: s.need,
      previous: s.previous,
      savedTranslation: s.savedTranslation,
    })),
    saved,
  };
  const res = await claude({
    system: qi.buildSystem(input),
    content: [{ type: "text", text: qi.buildUserText(input) }],
    schema: qi.buildSchema(input),
    effort: "low",
    // 넘으면 답을 통째로 버리므로 잰 값의 1.5배쯤으로 둔다. 모델이 생각하는 데 답보다 많이 쓴다
    // (뜻 4개에 일본어 15,000, 다른 언어 8,000까지 나왔다. 100초 안에 끝나는 길이이기도 하다)
    // 일본어의 요미가나 몫: 새 문장은 뜻마다, 저장한 문장은 길이만큼
    maxTokens: 2000 + (learner.lang === "ja" ? 5000 : 3500) * part.length +
      saved.reduce((n, s) => n + 200 + 10 * s.length, 0),
    log: { fn: "next_item", userId: learner.userId, promptVersion: qi.PROMPT_VERSION },
  });
  return { items: qi.cleanOutput(res.json, input.senses, learner.lang), readings: qi.cleanSaved(res.json, saved) };
}

async function saveNewItems(
  admin: SupabaseClient,
  userId: string,
  part: SenseForItems[],
  out: qi.QuizItemsOut[],
): Promise<void> {
  const items = buildAiRows(part, out);
  if (items.length) must(await admin.from("quiz_items").insert(items.map((r) => ({ ...r, user_id: userId }))));
  const tags = autoTags(part, out);
  if (!tags.length) return;
  const { error } = await admin.rpc("apply_auto_tags", { p_user_id: userId, p_items: tags });
  if (error) console.error(JSON.stringify({ fn: "auto_tags", error: error.message }));
}

/** 저장할 때 이미 만든 문제(플래시카드, 저장한 문장의 빈칸)에 예문·요미가나·번역 속 정답 자리를 붙인다 */
async function patchExistingPrompts(
  admin: SupabaseClient,
  part: SenseWork[],
  out: qi.QuizItemsOut[],
  readings: Map<string, FuriganaPart[]>,
): Promise<void> {
  const update = async (item: { id: string; prompt: Prompt }, add: Prompt) => {
    if (!Object.keys(add).length) return;
    // 만드는 사이 지운 표현의 문제는 비워져 있다(retired). 읽어 둔 내용을 다시 써 넣지 않는다
    const { error } = await admin.from("quiz_items").update({ prompt: { ...item.prompt, ...add } }).eq("id", item.id)
      .neq("status", "retired");
    if (error) console.error(JSON.stringify({ fn: "quiz_items", error: error.message }));
  };
  for (const [k, s] of part.entries()) {
    const made = out.find((o) => o.key === `s${k}`);
    const reading = s.saved ? readings.get(s.saved) : undefined;
    if (s.flashcard) await update(s.flashcard, flashcardExample(s.flashcard.prompt, made?.clozes[0], reading));
    for (const q of s.savedClozes) {
      // 다른 문장으로 만든 문제면 blankFurigana가 null
      const furigana = blankFurigana(reading, String(q.prompt?.sentence ?? ""));
      // 번역이 다른 저장 문제에는 자리가 맞지 않는다
      const marks = q.prompt?.translation === s.savedTranslation ? made?.savedMarks : null;
      await update(q, { ...(furigana ? { furigana } : {}), ...(marks ? { translation_marks: marks } : {}) });
    }
  }
}

/** 플래시카드 앞면 예문 = 첫 새 문장 (저장한 문장이 없을 때만 앱이 쓴다) */
function flashcardExample(
  prompt: Prompt | null,
  first: qi.QuizItemsOut["clozes"][number] | undefined,
  reading: FuriganaPart[] | undefined,
): Prompt {
  const add: Prompt = {};
  if (first && !prompt?.example) {
    add.example = qi.filled(first);
    add.example_translation = first.translation;
    if (first.furigana) add.furigana = first.furigana;
  }
  // 저장한 문장이 있으면 앱은 그 문장을 보여 주므로 그쪽 것으로
  if (reading) add.furigana = reading;
  return add;
}

/** 방금 푼 문제의 뜻 (채점 뒤 채울 때) */
export interface PlayedSense {
  sense_id: string;
  expression: string;
  meaning: string;
  lang: string;
}

/**
 * 문제를 하나 풀면 백그라운드로: 새 문장이 5개가 안 되는 뜻은 채우고, 쓸 AI 작문이 없으면 하나 만든다.
 * 전에 만들다 실패했어도 다음에 어떤 문제든 풀 때 다시 만든다. 문장을 채울 때 첫 작문도 같이 만들어서 차례로 한다
 */
export async function refillItems(
  admin: SupabaseClient,
  userId: string,
  sense: PlayedSense,
  claude: CallClaude,
): Promise<void> {
  try {
    await generateSentences(admin, userId, [sense.sense_id], claude);
  } finally {
    await generateNextCompose(admin, userId, sense, claude);
  }
}

async function generateNextCompose(
  admin: SupabaseClient,
  userId: string,
  sense: PlayedSense,
  claude: CallClaude,
): Promise<void> {
  const items = (must(
    await admin.from("quiz_items").select("prompt, status")
      .eq("sense_id", sense.sense_id).eq("type", "compose_ai").order("created_at", { ascending: false }),
  ) ?? []) as { prompt: Prompt | null; status: string }[];
  if (items.some((q) => q.status === "ready")) return;

  const { level } = await loadLearner(admin, userId, sense.lang);
  const input: nextP.NextItemInput = {
    targetLang: sense.lang,
    level,
    expression: sense.expression,
    meaning: sense.meaning,
    previous: items.slice(0, 5).map((q) => String(q.prompt?.instruction ?? "")).filter(Boolean),
  };
  const res = await claude({
    system: nextP.buildSystem(input),
    content: [{ type: "text", text: nextP.buildUserText(input) }],
    schema: nextP.SCHEMA,
    effort: "low",
    maxTokens: 2000,
    log: { fn: "next_item", userId, promptVersion: nextP.PROMPT_VERSION },
  });
  const made = res.json as { prompt?: string; model_answer?: string } | null;
  if (!made?.prompt || !made.model_answer) return;
  // 만드는 사이 뜻을 고쳤거나 지웠으면 옛 뜻의 문제다
  const now = must(
    await admin.from("senses").select("meaning, deleted_at").eq("id", sense.sense_id).maybeSingle(),
  ) as { meaning: string; deleted_at: string | null } | null;
  if (!now || now.deleted_at || now.meaning !== sense.meaning) return;
  const row = composeRow(sense, { prompt: made.prompt, model_answer: made.model_answer });
  must(await admin.from("quiz_items").insert({ ...row, user_id: userId }));
}
