import { deepStrictEqual as assertEquals } from "node:assert";
import { autoTags, type SenseForItems } from "./quiz_items.ts";
import * as qi from "./prompts/quiz_items_v10.ts";

const sense = (expression_id: string, needTags = true): SenseForItems => ({
  sense_id: "s",
  expression_id,
  expression: "x",
  meaning: "뜻",
  reading: null,
  previous: [],
  saved: null,
  savedTranslation: null,
  made: 0,
  need: 5,
  needCompose: false,
  needTags,
});
const clean = (answers: { topic?: unknown; slang?: unknown }[]) =>
  qi.cleanOutput(
    { items: answers.map((a, i) => ({ key: `s${i}`, clozes: [], ...a })) },
    answers.map((_, i) => ({ key: `s${i}`, count: 5, previous: [], savedTranslation: null })),
  );

Deno.test("태그: 없음은 [], 답이 없거나 모르는 주제면 null", () => {
  assertEquals(
    clean([
      { topic: "travel", slang: false },
      { topic: "none", slang: true },
      { topic: "none", slang: false },
      { topic: "food", slang: false },
      {},
    ]).map((o) => o.tags),
    [["travel"], ["slang"], [], null, null],
  );
});

Deno.test("autoTags: 표현마다 주제 하나와 슬랭, 이미 붙인 표현과 답이 없는 표현은 뺀다", () => {
  const senses = [sense("a"), sense("a"), sense("b"), sense("c", false), sense("d")];
  const out = clean([
    { topic: "none", slang: true },
    { topic: "media", slang: false },
    { topic: "none", slang: false },
    { topic: "work", slang: false },
    {},
  ]);
  assertEquals(autoTags(senses, out), [
    { expression_id: "a", keys: ["media", "slang"] },
    { expression_id: "b", keys: [] },
  ]);
});

Deno.test("quiz_items_v10: 새 표현이 있을 때만 태그를 묻는다", () => {
  const input = (tags: boolean): qi.QuizItemsInput => ({
    targetLang: "en",
    nativeLang: "ko",
    level: "A1",
    compose: false,
    tags,
    senses: [],
    saved: [],
  });
  const asks = (i: qi.QuizItemsInput) =>
    [qi.buildSystem(i), JSON.stringify(qi.buildSchema(i))].map((x) => x.includes('"topic"'));
  assertEquals([asks(input(true)), asks(input(false))], [[true, true], [false, false]]);
});
