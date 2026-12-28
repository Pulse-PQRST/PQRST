import { deepStrictEqual as assertEquals } from "node:assert";
import { marksFor, parseMarks } from "./marks.ts";
import { buildAiRows } from "./quiz_items.ts";
import * as qi from "./prompts/quiz_items_v10.ts";

const bold = (s: string) => {
  const x = parseMarks(s);
  return [x.text, ...x.marks.map(([a, b]) => x.text.slice(a, b))];
};

Deno.test("parseMarks: 기호를 떼고 위치만, 둘로 나뉜 말도", () => {
  assertEquals(bold("신발을 **벗어** 주세요."), ["신발을 벗어 주세요.", "벗어"]);
  assertEquals(bold("저는 **더 이상** 담배를 **피우지 않아요**."), [
    "저는 더 이상 담배를 피우지 않아요.",
    "더 이상",
    "피우지 않아요",
  ]);
  assertEquals(bold("**잘 먹겠습니다**."), ["잘 먹겠습니다.", "잘 먹겠습니다"]);
  assertEquals(bold("신발을** 벗어 **주세요."), ["신발을 벗어 주세요.", "벗어"]);
  assertEquals(parseMarks("표시 없음"), { text: "표시 없음", marks: [], ok: true });
});

Deno.test("parseMarks: 깨진 표시는 기호를 떼고 버린다", () => {
  assertEquals(parseMarks("신발을 **벗어 주세요."), { text: "신발을 벗어 주세요.", marks: [], ok: false });
  assertEquals(parseMarks("신발을 ****벗어 주세요."), { text: "신발을 벗어 주세요.", marks: [], ok: false });
});

Deno.test("marksFor: 저장한 번역의 글자가 바뀌면 버린다", () => {
  assertEquals(marksFor("월급을 올려 줬어요.", "월급을 **올려** 줬어요."), [[4, 6]]);
  assertEquals(marksFor("월급을 올려 줬어요.", "월급을 **올렸어요**."), null);
  assertEquals(marksFor("월급을 올려 줬어요.", "월급을 올려 줬어요."), null);
});

Deno.test("새 문장: 번역은 기호 없이, 위치는 translation_marks로", () => {
  const cz = (sentence: string, translation: string) => ({
    sentence,
    answer: "raise",
    accepted_answers: [],
    translation,
  });
  const sense = {
    sense_id: "s-a",
    expression_id: "e",
    expression: "raise",
    meaning: "높이다",
    reading: null,
    previous: [],
    saved: null,
    savedTranslation: "월급을 올려 줬어요.",
    made: 0,
    need: 5,
    needCompose: false,
    needTags: false,
  };
  const out = qi.cleanOutput({
    items: [{
      key: "s0",
      clozes: [cz("They ___ prices.", "가격을 **올려요**."), cz("Please ___ it.", "그것을 **올려 주세요.")],
      saved_marked: "월급을 **올려** 줬어요.",
    }],
  }, [{ key: "s0", count: 5, previous: [], savedTranslation: sense.savedTranslation }]);
  assertEquals(buildAiRows([sense], out).map((r) => [r.prompt.translation, r.prompt.translation_marks]), [
    ["가격을 올려요.", [[4, 7]]],
    ["그것을 올려 주세요.", undefined],
  ]);
  assertEquals(out[0].savedMarks, [[4, 6]]);
});

Deno.test("quiz_items_v10: 저장한 번역이 있을 때만 saved_marked를 묻는다", () => {
  const input = (savedTranslation: string | null): qi.QuizItemsInput => ({
    targetLang: "en",
    nativeLang: "ko",
    level: "A1",
    compose: false,
    tags: false,
    saved: [],
    senses: [{ key: "s0", expression: "x", meaning: "y", reading: null, count: 5, previous: [], savedTranslation }],
  });
  const asks = (i: qi.QuizItemsInput) =>
    [qi.buildSystem(i), JSON.stringify(qi.buildSchema(i))].map((x) => x.includes("saved_marked"));
  assertEquals([asks(input("번역")), asks(input(null))], [[true, true], [false, false]]);
  assertEquals(qi.buildUserText(input("번역")).includes('saved translation: "번역"'), true);
});
