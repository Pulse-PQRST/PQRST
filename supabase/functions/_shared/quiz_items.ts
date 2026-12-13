// 저장 뒤 첫 AI 문제 (plan.md §12-G #28 ①)
//   그 저장에서 새로 생긴 뜻을 모아 Haiku 1회(effort low, llm_calls fn 'next_item', prompts/quiz_items_v1.ts)
//   → 뜻마다 AI 예문 빈칸(cloze_ai)·작문(compose_ai) 하나씩 quiz_items에 넣고, 플래시카드 앞면에 예문을 붙인다.
//   실패하면 AI 문제만 없음 — a·b·d는 저장 때 이미 있고, 다음 next_item이 채운다. 저장 응답은 기다리지 않음.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallClaude } from "./anthropic.ts";
import { acceptedWithReading } from "./text.ts";
import * as qi from "./prompts/quiz_items_v1.ts";

/** 한 번에 보내는 뜻 수 (출력 길이 제한) — 넘으면 나눠서 호출 */
const CHUNK = 8;

export interface SenseForItems {
  sense_id: string;
  expression: string; // 기본형 우선
  surface: string; // 저장한 표현 글자
  meaning: string;
  reading: string | null;
  context: string | null;
}

export interface AiItemRow {
  sense_id: string;
  type: "cloze_ai" | "compose_ai";
  prompt: Record<string, unknown>;
  accepted_answers: string[];
  model_answer: string;
}

/** LLM 출력 → quiz_items 행·플래시카드 예문 (순수 함수, 테스트용) */
export function buildAiRows(
  senses: SenseForItems[],
  out: qi.QuizItemsOut[],
): { rows: AiItemRow[]; examples: { sense_id: string; example: { sentence: string; translation: string } }[] } {
  const rows: AiItemRow[] = [];
  const examples: { sense_id: string; example: { sentence: string; translation: string } }[] = [];
  out.forEach((o) => {
    const s = senses[Number(o.key.slice(1))];
    if (!s) return;
    if (o.cloze) {
      rows.push({
        sense_id: s.sense_id,
        type: "cloze_ai",
        prompt: { sentence: o.cloze.sentence, translation: o.cloze.translation, hint: s.meaning },
        accepted_answers: [
          ...acceptedWithReading(o.cloze.answer, [s.expression], s.reading), // 읽기는 기본형의 것
          ...o.cloze.accepted_answers,
        ],
        model_answer: o.cloze.answer,
      });
    }
    if (o.compose) {
      rows.push({
        sense_id: s.sense_id,
        type: "compose_ai",
        prompt: { instruction: o.compose.prompt, hint: `${s.expression} — ${s.meaning}` },
        accepted_answers: [],
        model_answer: o.compose.model_answer,
      });
    }
    if (o.example) examples.push({ sense_id: s.sense_id, example: o.example });
  });
  return { rows, examples };
}

export async function generateFirstAiItems(
  admin: SupabaseClient,
  userId: string,
  senseIds: string[],
  claude: CallClaude,
): Promise<void> {
  if (!senseIds.length) return;
  const { data, error } = await admin.from("senses")
    .select("id, meaning, reading, expressions(text, base_form, lang), contexts(sentence, saved_at)")
    .eq("user_id", userId).in("id", senseIds);
  if (error) throw error;
  // deno-lint-ignore no-explicit-any
  const rows = (data ?? []) as any[];
  if (!rows.length) return;
  const lang: string = rows[0].expressions?.lang;

  const [{ data: ul }, { data: prof }] = await Promise.all([
    admin.from("user_languages").select("level").eq("user_id", userId).eq("lang", lang).maybeSingle(),
    admin.from("profiles").select("level, native_lang").eq("id", userId).single(),
  ]);
  const level = ul?.level ?? prof?.level ?? "A1";
  const nativeLang = prof?.native_lang ?? "ko";

  const senses: SenseForItems[] = rows
    .filter((r) => r.expressions?.lang === lang)
    .map((r) => {
      // deno-lint-ignore no-explicit-any
      const ctx = ((r.contexts ?? []) as any[]).filter((c) => c.sentence)
        .sort((a, b) => String(b.saved_at).localeCompare(String(a.saved_at)))[0];
      return {
        sense_id: r.id,
        expression: r.expressions.base_form ?? r.expressions.text,
        surface: r.expressions.text,
        meaning: r.meaning,
        reading: r.reading ?? null,
        context: ctx?.sentence ?? null,
      };
    });

  for (let i = 0; i < senses.length; i += CHUNK) {
    const part = senses.slice(i, i + CHUNK);
    const input: qi.QuizItemsInput = {
      targetLang: lang,
      nativeLang,
      level,
      senses: part.map((s, k) => ({
        key: `s${k}`,
        expression: s.expression,
        meaning: s.meaning,
        reading: s.reading,
        context: s.context,
      })),
    };
    const res = await claude({
      system: qi.buildSystem(input),
      content: [{ type: "text", text: qi.buildUserText(input) }],
      schema: qi.SCHEMA,
      effort: "low",
      maxTokens: 1500 + 700 * part.length,
      log: { fn: "next_item", userId, promptVersion: qi.PROMPT_VERSION },
    });
    const out = qi.cleanOutput(res.json, new Set(input.senses.map((s) => s.key)));
    const { rows: items, examples } = buildAiRows(part, out);
    if (items.length) {
      const { error: e2 } = await admin.from("quiz_items").insert(items.map((r) => ({ ...r, user_id: userId })));
      if (e2) throw e2;
    }
    // 플래시카드 앞면 예문 ([F6] 플래시카드 예문 추천안 ②) — 기존 prompt에 example만 더함
    for (const ex of examples) {
      const { data: fc } = await admin.from("quiz_items").select("id, prompt")
        .eq("sense_id", ex.sense_id).eq("type", "flashcard").limit(1).maybeSingle();
      if (!fc) continue;
      await admin.from("quiz_items").update({
        prompt: {
          ...(fc.prompt as Record<string, unknown>),
          example: ex.example.sentence,
          example_translation: ex.example.translation,
        },
      }).eq("id", fc.id);
    }
  }
}
