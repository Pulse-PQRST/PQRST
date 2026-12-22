// 새 문장 문제: 뜻마다 빈칸(cloze_ai) 5개 + 작문(compose_ai) 1개를 Haiku(low)로 만든다
//   - 저장·뜻 추가 뒤 백그라운드로 한 번 (generateSentences)
//   - 5개가 안 되는 뜻은 문제를 풀 때 /grade가 채운다 (전에 저장한 표현, 생성이 실패한 뜻)
//   언제 새 문장을 내는지는 DB가 정한다 (pick_quiz_item). 실패해도 a·b·d는 저장 때 이미 있다
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallClaude } from "./anthropic.ts";
import { acceptedWithReading } from "./text.ts";
import * as qi from "./prompts/quiz_items_v2.ts";

/** 뜻마다 갖고 있을 새 문장 수 */
export const SENTENCES_PER_SENSE = 5;
/** 한 번에 보내는 뜻 수 (출력 길이 제한) — 넘으면 나눠서 동시에 호출 */
const CHUNK = 4;

export interface SenseForItems {
  sense_id: string;
  expression: string; // 기본형 우선
  meaning: string;
  reading: string | null;
  /** 저장한 문장 + 전에 만든 문장 */
  previous: string[];
  /** 지금까지 만든 새 문장 수 (prompt.n을 이어 붙임) */
  made: number;
  /** 더 만들 수 */
  need: number;
  /** 작문 문제가 하나도 없음 */
  needCompose: boolean;
}

export interface AiItemRow {
  sense_id: string;
  type: "cloze_ai" | "compose_ai";
  prompt: Record<string, unknown>;
  accepted_answers: string[];
  model_answer: string;
}

/** LLM 출력 → quiz_items 행 */
export function buildAiRows(senses: SenseForItems[], out: qi.QuizItemsOut[]): AiItemRow[] {
  const rows: AiItemRow[] = [];
  for (const o of out) {
    const s = senses[Number(o.key.slice(1))];
    if (!s) continue;
    o.clozes.forEach((c, i) =>
      rows.push({
        sense_id: s.sense_id,
        type: "cloze_ai",
        prompt: { sentence: c.sentence, translation: c.translation, hint: s.meaning, n: s.made + i },
        accepted_answers: [
          ...acceptedWithReading(c.answer, [s.expression], s.reading), // 읽기는 기본형의 것
          ...c.accepted_answers,
        ],
        model_answer: c.answer,
      })
    );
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
      "id, meaning, reading, expressions(text, base_form, lang), contexts(sentence), quiz_items(id, type, status, prompt, model_answer)",
    )
    .eq("user_id", userId).in("id", senseIds);
  if (error) throw error;
  // deno-lint-ignore no-explicit-any
  const rows = (data ?? []) as any[];
  if (!rows.length) return;
  const lang: string = rows[0].expressions?.lang;

  const flashcards = new Map<string, { id: string; prompt: Record<string, unknown> }>();
  const senses: SenseForItems[] = [];
  for (const r of rows) {
    if (r.expressions?.lang !== lang) continue;
    // deno-lint-ignore no-explicit-any
    const items = (r.quiz_items ?? []) as any[];
    const clozes = items.filter((q) => q.type === "cloze_ai");
    const need = SENTENCES_PER_SENSE - clozes.filter((q) => q.status === "ready").length;
    if (need <= 0) continue;
    const fc = items.find((q) => q.type === "flashcard");
    if (fc && !fc.prompt?.example) flashcards.set(r.id, fc);
    senses.push({
      sense_id: r.id,
      expression: r.expressions.base_form ?? r.expressions.text,
      meaning: r.meaning,
      reading: r.reading ?? null,
      previous: [
        // deno-lint-ignore no-explicit-any
        ...new Set<string>((r.contexts ?? []).map((c: any) => c.sentence).filter(Boolean)),
        ...clozes.map((q) => qi.filled({ sentence: String(q.prompt?.sentence ?? ""), answer: q.model_answer ?? "" })),
      ].slice(0, 12),
      made: clozes.length,
      need,
      needCompose: !items.some((q) => q.type === "compose_ai"),
    });
  }
  if (!senses.length) return;

  const [{ data: ul }, { data: prof }] = await Promise.all([
    admin.from("user_languages").select("level").eq("user_id", userId).eq("lang", lang).maybeSingle(),
    admin.from("profiles").select("level, native_lang").eq("id", userId).single(),
  ]);

  const run = async (part: SenseForItems[]) => {
    const input: qi.QuizItemsInput = {
      targetLang: lang,
      nativeLang: prof?.native_lang ?? "ko",
      level: ul?.level ?? prof?.level ?? "A1",
      compose: part.some((s) => s.needCompose),
      senses: part.map((s, k) => ({
        key: `s${k}`,
        expression: s.expression,
        meaning: s.meaning,
        reading: s.reading,
        count: s.need,
        previous: s.previous,
      })),
    };
    const res = await claude({
      system: qi.buildSystem(input),
      content: [{ type: "text", text: qi.buildUserText(input) }],
      schema: qi.buildSchema(input.compose),
      effort: "low",
      maxTokens: 1500 + 1500 * part.length,
      log: { fn: "next_item", userId, promptVersion: qi.PROMPT_VERSION },
    });
    const items = buildAiRows(part, qi.cleanOutput(res.json, input.senses));
    if (!items.length) return;
    const { error: e2 } = await admin.from("quiz_items").insert(items.map((r) => ({ ...r, user_id: userId })));
    if (e2) throw e2;
    // 플래시카드 앞면 예문 = 첫 새 문장 (저장한 문장이 없을 때만 앱이 쓴다)
    for (const s of part) {
      const fc = flashcards.get(s.sense_id);
      const first = items.find((r) => r.sense_id === s.sense_id && r.type === "cloze_ai");
      if (!fc || !first) continue;
      await admin.from("quiz_items").update({
        prompt: {
          ...fc.prompt,
          example: qi.filled({ sentence: String(first.prompt.sentence), answer: first.model_answer }),
          example_translation: first.prompt.translation,
        },
      }).eq("id", fc.id);
    }
  };

  const parts: SenseForItems[][] = [];
  for (let i = 0; i < senses.length; i += CHUNK) parts.push(senses.slice(i, i + CHUNK));
  const failed = (await Promise.allSettled(parts.map(run))).find((r) => r.status === "rejected");
  if (failed) throw (failed as PromiseRejectedResult).reason;
}
