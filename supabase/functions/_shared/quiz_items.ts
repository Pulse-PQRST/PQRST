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
import { acceptedWithReading, hasHan } from "./text.ts";
import * as qi from "./prompts/quiz_items_v7.ts";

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
      rows.push({
        sense_id: s.sense_id,
        type: "compose_ai",
        prompt: { instruction: o.compose.prompt, hint: `${s.expression} — ${s.meaning}` },
        accepted_answers: [],
        model_answer: o.compose.model_answer,
      });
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
    .in("id", part.map((s) => s.sense_id));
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

/** 뜻마다 새 문장이 5개가 되게 채운다. 이미 5개면 아무것도 안 함 */
export async function generateSentences(
  admin: SupabaseClient,
  userId: string,
  senseIds: string[],
  claude: CallClaude,
): Promise<void> {
  if (!senseIds.length) return;
  const { data, error } = await admin.from("senses")
    .select(
      "id, meaning, reading, expressions(id, text, base_form, lang, auto_tagged_at), contexts(sentence, saved_at), quiz_items(id, type, status, prompt, model_answer)",
    )
    .eq("user_id", userId).in("id", senseIds);
  if (error) throw error;
  // deno-lint-ignore no-explicit-any
  const rows = (data ?? []) as any[];
  if (!rows.length) return;
  const lang: string = rows[0].expressions?.lang;

  const flashcards = new Map<string, { id: string; prompt: Record<string, unknown> }>();
  const savedClozes = new Map<string, { id: string; prompt: Record<string, unknown> }[]>();
  const senses: SenseForItems[] = [];
  for (const r of rows) {
    if (r.expressions?.lang !== lang) continue;
    // deno-lint-ignore no-explicit-any
    const items = (r.quiz_items ?? []) as any[];
    const clozes = items.filter((q) => q.type === "cloze_ai");
    const need = SENTENCES_PER_SENSE - clozes.filter((q) => q.status === "ready").length;
    if (need <= 0) continue;
    const fc = items.find((q) => q.type === "flashcard");
    if (fc) flashcards.set(r.id, fc);
    const saves = items.filter((q) => q.type === "cloze_saved");
    savedClozes.set(r.id, saves);
    const saved = lang === "ja" ? savedSentence(r.contexts) : null;
    senses.push({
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
      savedTranslation: saves.map((q) => q.prompt?.translation).find((x) => typeof x === "string" && x.trim()) ?? null,
      made: clozes.length,
      need,
      needCompose: !items.some((q) => q.type === "compose_ai" && q.status !== "retired"),
      needTags: !r.expressions.auto_tagged_at,
    });
  }
  if (!senses.length) return;

  const [{ data: ul }, { data: prof }] = await Promise.all([
    admin.from("user_languages").select("level").eq("user_id", userId).eq("lang", lang).maybeSingle(),
    admin.from("profiles").select("level, native_lang").eq("id", userId).single(),
  ]);

  const update = async (id: string, prompt: Record<string, unknown>) => {
    const { error } = await admin.from("quiz_items").update({ prompt }).eq("id", id);
    if (error) console.error(JSON.stringify({ fn: "quiz_items", error: error.message }));
  };

  const run = async (part: SenseForItems[]) => {
    // 한 문장에서 표현을 여러 개 저장하면 문장은 한 번만 보낸다
    const saved = [...new Set(part.map((s) => s.saved).filter((s) => s !== null))];
    const input: qi.QuizItemsInput = {
      targetLang: lang,
      nativeLang: prof?.native_lang ?? "ko",
      level: ul?.level ?? prof?.level ?? "A1",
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
      // 요미가나 몫: 새 문장은 뜻마다, 저장한 문장은 길이만큼
      maxTokens: 1500 + (lang === "ja" ? 2500 : 1500) * part.length +
        saved.reduce((n, s) => n + 200 + 10 * s.length, 0),
      log: { fn: "next_item", userId, promptVersion: qi.PROMPT_VERSION },
    });
    const out = await stillNeeded(admin, part, qi.cleanOutput(res.json, input.senses));
    const items = buildAiRows(part, out);
    if (items.length) {
      const { error: e2 } = await admin.from("quiz_items").insert(items.map((r) => ({ ...r, user_id: userId })));
      if (e2) throw e2;
    }
    const tags = autoTags(part, out);
    if (tags.length) {
      const { error: e3 } = await admin.rpc("apply_auto_tags", { p_user_id: userId, p_items: tags });
      if (e3) console.error(JSON.stringify({ fn: "auto_tags", error: e3.message }));
    }
    const readings = qi.cleanSaved(res.json, saved);
    for (const [k, s] of part.entries()) {
      // 플래시카드 앞면 예문 = 첫 새 문장 (저장한 문장이 없을 때만 앱이 쓴다)
      const fc = flashcards.get(s.sense_id);
      const made = out.find((o) => o.key === `s${k}`);
      const first = made?.clozes[0];
      const reading: FuriganaPart[] | undefined = s.saved ? readings.get(s.saved) : undefined;
      const add: Record<string, unknown> = {};
      if (fc && first && !fc.prompt?.example) {
        add.example = qi.filled(first);
        add.example_translation = first.translation;
        if (first.furigana) add.furigana = first.furigana;
      }
      // 저장한 문장이 있으면 앱은 그 문장을 보여 주므로 그쪽 것으로
      if (reading) add.furigana = reading;
      if (fc && Object.keys(add).length) await update(fc.id, { ...fc.prompt, ...add });
      // 저장한 문장의 빈칸 문제. 다른 문장으로 만든 문제면 blankFurigana가 null
      for (const q of savedClozes.get(s.sense_id) ?? []) {
        const furigana = blankFurigana(reading, String(q.prompt?.sentence ?? ""));
        // 번역이 다른 저장 문제에는 자리가 맞지 않는다
        const marks = q.prompt?.translation === s.savedTranslation ? made?.savedMarks : null;
        if (!furigana && !marks) continue;
        await update(q.id, {
          ...q.prompt,
          ...(furigana ? { furigana } : {}),
          ...(marks ? { translation_marks: marks } : {}),
        });
      }
    }
  };

  const parts: SenseForItems[][] = [];
  for (let i = 0; i < senses.length; i += CHUNK) parts.push(senses.slice(i, i + CHUNK));
  const failed = (await Promise.allSettled(parts.map(run))).find((r) => r.status === "rejected");
  if (failed) throw (failed as PromiseRejectedResult).reason;
}
