// MCP 서버 정의 — 도구 이름·설명(=Claude에게 주는 규칙)·입력 스키마. 동작은 tools.ts
//   규칙은 추출 프롬프트(extract_v14)와 같은 기준으로 적는다 (앱 공유로 저장한 것과 품질을 맞추려고)
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { SUPPORTED_LANGS } from "../_shared/prompts/extract_v14.ts";
import { getLearner, getTodayReview, MAX_EXPRESSIONS, saveExpressions, type ToolDeps, ToolError } from "./tools.ts";

const INSTRUCTIONS =
  `Pullin’ is the user's language-learning app: it keeps foreign-language expressions and schedules spaced review.
- Call get_learner first: meanings must be written in the user's native language, and recommended/is_easy/cefr depend on their level.
- Call save_expressions only when the user asks to save (e.g. "save these", "add to my app"). Save expressions that came up in this conversation.
- get_today_review gives the cards due today. Use it to quiz the user in conversation; nothing you grade is recorded in the app.`;

const SAVE_RULES = `Save foreign-language expressions from this conversation to the user's Pullin’ app.
Before calling, know the user's native language and level (get_learner). The saved items appear in the app's review list (or the library if auto-save is on).

Rules (same as the app's own extraction)
- One call per language. "language": ${SUPPORTED_LANGS.join(", ")}.
- Up to ${MAX_EXPRESSIONS} expressions. Prefer multi-word expressions (idioms, phrasal verbs, collocations) over their single words when the phrase carries the meaning; do not list both the phrase and its parts unless each is useful alone.
- "expression": in the exact form it has in "context", not the dictionary form (食べた, not 食べる; keep accents, no surrounding punctuation), spelled correctly if the user mistyped a word on its own, first letter lower case unless capitals are always required (proper nouns, English "I", acronyms; then "proper_noun": true).
- "base_form": the dictionary form (infinitive, singular, reflexive verb with "se", 食べる for 食べた), or null if the same. The card shows this form, so the meaning, reading and grammar must describe it; a noun for a woman keeps its own form (abogada, not abogado); an expression keeps someone or one's for the people in it (give someone a hand); a greeting stays as it is said; a dialect or slang word stays itself, not the standard word (put that in the tip).
- "kind": word, phrase (collocation, phrasal verb) or idiom (meaning not from its parts). "pos": noun, verb, adjective, adverb, phrase, idiom or other.
- "context": one natural example sentence in the foreign language, ideally the one from the conversation, with its translation in the native language. Optional but strongly preferred.
- "senses": 1 to 3 meanings. The meaning used in the context comes first with "in_context": true (exactly one). Add others only if a learner would confuse them.
  - "meaning": in the user's native language, short like a dictionary gloss (no full sentences).
  - "reading": Japanese — hiragana reading (always, even for kana-only words). Chinese — Hanyu Pinyin with tone marks, syllables separated by spaces. Other languages — null.
  - "cefr": your estimate of the level of this meaning (CEFR for every language).
  - "grammar" (other keys null): Spanish and French nouns — "gender" (m, f or n), "article" (Spanish el/la; French le, la, or l' before a vowel sound) and "plural", per meaning; Japanese — verbs "verb_class" (godan, ichidan, irregular), adjectives "adj_class" (i, na); Chinese nouns — "measure_word" (个, 本 …); English — all null.
  - "tip": one short note in the native language that helps remember or use it (collocation, false friend, nuance), or null.
- "recommended": false only for items the user probably knows already; "is_easy": true if clearly below their level. Defaults: recommended true, is_easy false.
- "source_text": optional short excerpt of the conversation the expressions came from (shown in the review list).`;

const nullableStr = z.string().max(500).nullable().optional();
const grammar = z.object({
  gender: z.enum(["m", "f", "n"]).nullable().optional(),
  article: nullableStr,
  plural: nullableStr,
  verb_class: z.enum(["godan", "ichidan", "irregular"]).nullable().optional(),
  adj_class: z.enum(["i", "na"]).nullable().optional(),
  measure_word: nullableStr,
});

const saveSchema = z.object({
  language: z.enum(SUPPORTED_LANGS),
  source_text: z.string().max(4000).nullable().optional(),
  expressions: z.array(z.object({
    expression: z.string().min(1).max(200),
    base_form: z.string().max(200).nullable().optional(),
    proper_noun: z.boolean().optional(),
    kind: z.enum(["word", "phrase", "idiom"]),
    pos: z.enum(["noun", "verb", "adjective", "adverb", "phrase", "idiom", "other"]),
    recommended: z.boolean().optional(),
    is_easy: z.boolean().optional(),
    context: z.object({
      sentence: z.string().min(1).max(500),
      translation: z.string().max(500).nullable().optional(),
    }).nullable().optional(),
    senses: z.array(z.object({
      meaning: z.string().min(1).max(200),
      reading: z.string().max(200).nullable().optional(),
      cefr: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]).nullable().optional(),
      grammar: grammar.nullable().optional(),
      tip: z.string().max(300).nullable().optional(),
      in_context: z.boolean().optional(),
    })).min(1).max(3),
  })).min(1).max(MAX_EXPRESSIONS),
});

const reviewSchema = z.object({
  language: z.enum(SUPPORTED_LANGS).optional().describe("Defaults to the language currently selected in the app."),
  limit: z.number().int().min(1).max(50).default(20),
});

const ok = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data) }] });

/** ToolError는 사용자에게 설명할 오류로, 그 밖의 것은 내부 오류로 돌려준다 */
async function run(fn: () => Promise<unknown>) {
  try {
    return ok(await fn());
  } catch (e) {
    if (e instanceof ToolError) {
      return {
        isError: true,
        content: [{ type: "text" as const, text: JSON.stringify({ error: e.code, message: e.message }) }],
      };
    }
    console.error(JSON.stringify({ fn: "mcp", error: String(e) }));
    return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({ error: "internal" }) }] };
  }
}

export function buildServer(deps: ToolDeps, userId: string): McpServer {
  const server = new McpServer({ name: "pqrst", version: "0.1.0" }, { instructions: INSTRUCTIONS });

  server.registerTool("get_learner", {
    title: "Learner profile",
    description:
      "The user's native language (write meanings in it), the languages they study with CEFR levels, and the language currently selected in the app.",
    annotations: { readOnlyHint: true },
  }, () => run(() => getLearner(deps, userId)));

  server.registerTool("save_expressions", {
    title: "Save expressions",
    description: SAVE_RULES,
    inputSchema: saveSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  }, (input) => run(() => saveExpressions(deps, userId, input)));

  server.registerTool("get_today_review", {
    title: "Today's review",
    description:
      "Cards due for review today in one language (expression, meaning, reading, grammar, tip, latest example sentence), plus how many are due in each language. Read-only: quiz the user in conversation; results are not recorded in the app.",
    inputSchema: reviewSchema,
    annotations: { readOnlyHint: true },
  }, ({ language, limit }) => run(() => getTodayReview(deps, userId, language ?? null, limit)));

  return server;
}
