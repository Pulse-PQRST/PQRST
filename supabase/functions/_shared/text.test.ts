// text.ts — NFKC·글자 n-gram·looseKey(일본어 탁점)·가나·병음 (plan.md §14.3, §14.7 순서 2)
import { deepStrictEqual as assertEquals, notDeepStrictEqual as assertNotEquals, ok as assert } from "node:assert";
import { answerKey, kataToHira, looseKey, ngrams, normalizeExpression, pinyinKey } from "./text.ts";
import { ruleMatch } from "./grade.ts";

Deno.test("normalizeExpression: NFKC — full/half width same, accents kept", () => {
  assertEquals(normalizeExpression("ＴＶ　Ｓｈｏｗ"), "tv show");
  assertEquals(normalizeExpression("ｶﾀｶﾅ"), "カタカナ");
  assertNotEquals(normalizeExpression("papá"), normalizeExpression("papa"));
});

Deno.test("looseKey: Japanese dakuten/handakuten are kept (が ≠ か, ぱ ≠ は)", () => {
  assertNotEquals(looseKey("が"), looseKey("か"));
  assertNotEquals(looseKey("ぱ"), looseKey("は"));
  assertNotEquals(looseKey("ば"), looseKey("ぱ"));
  // 라틴 악센트는 여전히 무시
  assertEquals(looseKey("Papá"), looseKey("papa"));
  assertEquals(looseKey("über"), looseKey("uber"));
});

Deno.test("looseKey: katakana = hiragana, full/half width", () => {
  assertEquals(kataToHira("タベル"), "たべる");
  assertEquals(looseKey("タベル"), looseKey("たべる"));
  assertEquals(looseKey("ｶﾞｯｺｳ"), looseKey("がっこう"));
});

Deno.test("ja: kana answer matches when reading is accepted (たべる = 食べる)", () => {
  const accepted = ["食べる", "たべる"];
  assert(ruleMatch("たべる", accepted, "ja").ok);
  assert(ruleMatch("タベル", accepted, "ja").ok);
  assert(ruleMatch("食べる", accepted, "ja").ok);
  assert(!ruleMatch("たへる", accepted, "ja").ok);
});

Deno.test("zh: pinyin tones ignored — xíng = xing2 = xing; ü as v/u", () => {
  assertEquals(pinyinKey("xíng"), "xing");
  assertEquals(pinyinKey("xing2"), "xing");
  assertEquals(pinyinKey("Zhōng guó"), "zhongguo");
  assertEquals(pinyinKey("zhong1guo2"), "zhongguo");
  assertEquals(pinyinKey("lǜ"), pinyinKey("lv4"));
  assertEquals(answerKey("xing2", "zh"), "xing");
  assertEquals(answerKey("行", "zh"), "行");
  const accepted = ["行", "xíng"];
  assert(ruleMatch("xing2", accepted, "zh").ok);
  assert(ruleMatch("xing", accepted, "zh").ok);
  assert(ruleMatch("行", accepted, "zh").ok);
  assert(!ruleMatch("hang", accepted, "zh").ok);
});

Deno.test("ngrams: Chinese sentence → character n-grams find saved expressions", () => {
  const g = ngrams("我们一起学习中文吧。", 4, 400, "zh");
  for (const k of ["中文", "学习", "我们", "中", "一起学习"]) assert(g.includes(k), k);
  // 문장 전체가 한 덩어리로 들어가지 않음
  assert(!g.includes("我们一起学习中文吧"));
});

Deno.test("ngrams: Japanese without lang hint uses CJK runs; Latin words unchanged", () => {
  const g = ngrams("昨日、寿司を食べた。");
  for (const k of ["寿司", "食べ", "昨日"]) assert(g.includes(k), k);
  const e = ngrams("¿Me pasas la papa, papá?");
  assert(e.includes("papá") && e.includes("la papa") && e.includes("me pasas la papa"));
});

Deno.test("ngrams: limit keeps 2-char grams first for long CJK text", () => {
  const long = "我们一起学习中文吧".repeat(60);
  const g = ngrams(long, 4, 400, "zh");
  assert(g.length <= 400);
  assertEquals(g[0].length, 2);
});
