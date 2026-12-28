import { deepStrictEqual as assertEquals } from "node:assert";
import { annotate, blankFurigana } from "./furigana.ts";
import { buildAiRows, savedSentence } from "./quiz_items.ts";
import * as qi from "./prompts/quiz_items_v10.ts";

const w = (text: string, reading: string) => ({ text, reading });

Deno.test("annotate: 送り仮名는 떼고 한자에만, 이어 붙이면 원래 문장", () => {
  const s = "昨日お茶を飲んで、寿司を食べた。";
  const parts = annotate(s, [
    w("昨日", "きのう"),
    w("お茶", "おちゃ"),
    w("飲んで", "のんで"),
    w("寿司", "すし"),
    w("食べた", "たべた"),
  ])!;
  assertEquals(parts.map((x) => x.text).join(""), s);
  assertEquals(parts.filter((x) => x.reading), [
    w("昨日", "きのう"),
    w("茶", "ちゃ"),
    w("飲", "の"),
    w("寿司", "すし"),
    w("食", "た"),
  ]);
});

Deno.test("annotate: 같은 낱말이 두 번이면 차례로, 가타카나 읽기는 히라가나로", () => {
  assertEquals(annotate("人と人", [w("人", "ひと"), w("人", "ヒト")]), [
    w("人", "ひと"),
    { text: "と" },
    w("人", "ひと"),
  ]);
});

Deno.test("annotate: 문장에 없거나 한자가 없거나 가나가 아닌 읽기는 버림", () => {
  assertEquals(annotate("水を飲む", [w("食べる", "たべる"), w("を", "を"), w("水", "mizu")]), null);
  assertEquals(annotate("水を飲む", undefined), null);
});

Deno.test("blankFurigana: 정답 자리는 읽기까지 빠진다", () => {
  const full = annotate("寿司を食べた。", [w("寿司", "すし"), w("食べた", "たべた")]);
  assertEquals(blankFurigana(full, "寿司を___。"), [w("寿司", "すし"), { text: "を___。" }]);
  assertEquals(blankFurigana(full, "___を食べた。"), [{ text: "___を" }, w("食", "た"), { text: "べた。" }]);
  // 정답과 걸친 조각은 읽기를 버린다
  assertEquals(blankFurigana(full, "寿___を食べた。"), [{ text: "寿___を" }, w("食", "た"), { text: "べた。" }]);
});

Deno.test("blankFurigana: 다른 문장이거나 빈칸 밖에 한자가 없으면 null", () => {
  const full = annotate("すしを食べた。", [w("食べた", "たべた")]);
  assertEquals(blankFurigana(full, "すしを___。"), null);
  assertEquals(blankFurigana(full, "パンを___。"), null);
  assertEquals(blankFurigana(full, "すしを食べた。"), null);
  assertEquals(blankFurigana(null, "すしを___。"), null);
});

Deno.test("quiz_items_v10: 일본어만 읽기를 묻는다", () => {
  const base = { nativeLang: "ko", level: "A1", compose: false, tags: false, senses: [] };
  const ja = { ...base, targetLang: "ja", saved: ["水を飲む。"] };
  const en = { ...base, targetLang: "en", saved: [] };
  const has = (x: unknown) => JSON.stringify(x).includes("furigana");
  assertEquals([has(qi.buildSystem(ja)), has(qi.buildSchema(ja))], [true, true]);
  assertEquals([has(qi.buildSystem(en)), has(qi.buildSchema(en))], [false, false]);
  assertEquals(qi.buildUserText(ja).includes('- key=c0 | "水を飲む。"'), true);
});

Deno.test("새 문장: 채운 문장으로 받은 읽기를 빈칸 문장에 맞춰 저장, 저장한 문장도 같이", () => {
  const sense = {
    sense_id: "s-a",
    expression_id: "e",
    expression: "食べる",
    meaning: "먹다",
    reading: "たべる",
    previous: [],
    saved: null,
    savedTranslation: null,
    made: 0,
    need: 5,
    needCompose: false,
    needTags: false,
  };
  const raw = {
    items: [{
      key: "s0",
      clozes: [{
        sentence: "朝にパンを___。",
        answer: "食べる",
        accepted_answers: [],
        translation: "…",
        furigana: [w("朝", "あさ"), w("食べる", "たべる")],
      }],
    }],
    saved: [{ key: "c0", furigana: [w("水", "みず")] }, { key: "c9", furigana: [w("水", "みず")] }],
  };
  const out = qi.cleanOutput(raw, [{ key: "s0", count: 5, previous: [], savedTranslation: null }]);
  assertEquals(buildAiRows([sense], out)[0].prompt.furigana, [w("朝", "あさ"), { text: "にパンを___。" }]);
  assertEquals([...qi.cleanSaved(raw, ["水をください。"])], [
    ["水をください。", [w("水", "みず"), { text: "をください。" }]],
  ]);
});

Deno.test("savedSentence: 가장 최근에 저장한 문장", () => {
  assertEquals(
    savedSentence([
      { sentence: "古い文", saved_at: "2026-12-01T00:00:00Z" },
      { sentence: "新しい文", saved_at: "2026-12-20T00:00:00Z" },
      { sentence: null, saved_at: "2026-12-21T00:00:00Z" },
    ]),
    "新しい文",
  );
  assertEquals(savedSentence(null), null);
});
