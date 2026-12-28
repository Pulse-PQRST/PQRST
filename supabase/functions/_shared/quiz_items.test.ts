import { deepStrictEqual as assertEquals, ok as assert } from "node:assert";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallClaude } from "./anthropic.ts";
import { clashesAtBlank } from "./text.ts";
import * as qi from "./prompts/quiz_items_v10.ts";
import { buildAiRows, generateSentences, situationOnly } from "./quiz_items.ts";

type Item = { id?: string; type: string; status: string; prompt?: Record<string, unknown>; model_answer?: string };
const row = (meaning: string, quiz_items: Item[]) => ({
  id: "s1",
  meaning,
  reading: null,
  expressions: { id: "e1", text: "give up", base_form: null, lang: "en", auto_tagged_at: "x" },
  contexts: [],
  quiz_items,
});

/** senses를 읽을 때마다 states를 차례로 준다. 넣은 문제를 돌려준다 */
async function run(states: ReturnType<typeof row>[], sentences: string[]) {
  const inserted: { type: string; prompt: { sentence?: string } }[] = [];
  let asked = 0;
  const chain = (data: unknown) => {
    // deno-lint-ignore no-explicit-any
    const c: any = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok) };
    for (const k of ["select", "eq", "neq", "is", "in", "update", "maybeSingle", "single"]) c[k] = () => c;
    return c;
  };
  const admin = {
    from: (t: string) =>
      t === "senses"
        ? chain([states.shift()])
        : t === "quiz_items"
        ? { ...chain(null), insert: (r: typeof inserted) => (inserted.push(...r), Promise.resolve({ error: null })) }
        : chain({ level: "B1", native_lang: "ko" }),
  } as unknown as SupabaseClient;
  const claude = (() => {
    asked++;
    const clozes = sentences.map((sentence) => ({
      sentence,
      answer: "give up",
      accepted_answers: [],
      translation: "",
    }));
    const json = { items: [{ key: "s0", clozes, compose: { prompt: "p", model_answer: "m" } }] };
    return Promise.resolve({ json, model: "m", stopReason: "end_turn", usage: null });
  }) as unknown as CallClaude;
  await generateSentences(admin, "u", ["s1"], claude);
  return { asked, clozes: inserted.filter((r) => r.type === "cloze_ai").length, compose: inserted.length };
}
const five = [1, 2, 3, 4, 5].map((n) => `Do not ___ on day ${n}.`);
const ready = (n: number): Item[] => Array.from({ length: n }, () => ({ type: "cloze_ai", status: "ready" }));

Deno.test("sentences: another request filled them while we waited → only what is missing", async () => {
  assertEquals(await run([row("포기하다", []), row("포기하다", [])], five), { asked: 1, clozes: 5, compose: 6 });
  const done = row("포기하다", [...ready(5), { type: "compose_ai", status: "ready" }]);
  assertEquals(await run([row("포기하다", []), done], five), { asked: 1, clozes: 0, compose: 0 });
  assertEquals((await run([row("포기하다", []), row("포기하다", ready(3))], five)).clozes, 2);
});

Deno.test("sentences: the meaning changed while we waited → nothing for the old meaning", async () => {
  assertEquals((await run([row("포기하다", []), row("그만두다", [])], five)).compose, 0);
});

Deno.test("sentences: an expression deleted while we waited stays blank, one deleted before is not asked about", async () => {
  const sense = {
    ...row("지키다", []),
    expressions: { id: "e1", text: "守る", base_form: null, lang: "ja", auto_tagged_at: "x" },
    contexts: [{ sentence: "約束を守る。", saved_at: "2026-12-28" }],
    quiz_items: [{ id: "f", type: "flashcard", status: "ready", prompt: { front: "守る", back: "지키다" } }],
  };
  const cards = [{ id: "f", status: "ready", prompt: sense.quiz_items[0].prompt as Record<string, unknown> }];
  let deleted = false;
  let asked = 0;
  /** 걸러 읽고 고치는 것까지 흉내 낸 DB. 지우면 문제를 비운다 (senses_purge) */
  const from = (table: string) => {
    let patch: { prompt: Record<string, unknown> } | null = null;
    let live = false;
    let id = "";
    let not = "";
    // deno-lint-ignore no-explicit-any
    const c: any = {
      select: () => c,
      in: () => c,
      single: () => c,
      maybeSingle: () => c,
      insert: () => Promise.resolve({ error: null }),
      update: (p: typeof patch) => (patch = p, c),
      eq: (k: string, v: string) => (k === "id" && (id = v), c),
      neq: (_: string, v: string) => (not = v, c),
      is: () => (live = true, c),
      then: (ok: (v: unknown) => unknown) => {
        if (patch) { for (const q of cards) if (q.id === id && q.status !== not) q.prompt = patch.prompt; }
        const data = table === "senses" ? (deleted && live ? [] : [sense]) : { level: "B1", native_lang: "ko" };
        return Promise.resolve({ data, error: null }).then(ok);
      },
    };
    return c;
  };
  const claude = (() => {
    asked++;
    deleted = true;
    cards[0] = { id: "f", status: "retired", prompt: {} };
    const saved = [{
      key: "c0",
      furigana: [{ text: "約束", reading: "やくそく" }, { text: "守る", reading: "まもる" }],
    }];
    return Promise.resolve({ json: { items: [], saved }, model: "m", stopReason: null, usage: null });
  }) as unknown as CallClaude;
  const admin = { from } as unknown as SupabaseClient;
  await generateSentences(admin, "u", ["s1"], claude);
  assertEquals(cards[0].prompt, {});
  await generateSentences(admin, "u", ["s1"], claude);
  assertEquals(asked, 1);
});

Deno.test("sentences: retired items do not count", async () => {
  const old = ready(5).map((q) => ({ ...q, status: "retired" }));
  const now = () => row("강둑", [...old, { type: "compose_ai", status: "retired" }]);
  assertEquals(await run([now(), now()], five), { asked: 1, clozes: 5, compose: 6 });
});

Deno.test("sentences: the answer must not show, no blank inside a word", async () => {
  const bad = ["Never ___, I said, never give up.", "They're ___s of old habits.", "We ___ at last."];
  assertEquals((await run([row("포기하다", []), row("포기하다", [])], bad)).clozes, 1);
});

Deno.test("AI items: up to 5 new sentences per sense, bad or repeated sentences dropped", () => {
  const base = {
    reading: null,
    saved: null,
    savedTranslation: null,
    made: 0,
    need: 5,
    needCompose: true,
    needTags: false,
    previous: [] as string[],
  };
  const senses = [
    { ...base, sense_id: "s-a", expression_id: "e", expression: "食べる", meaning: "먹다", reading: "たべる" },
    {
      ...base,
      sense_id: "s-b",
      expression_id: "e",
      expression: "papel",
      meaning: "역할",
      previous: ["Tiene un papel clave."],
      made: 3,
      need: 2,
      needCompose: false,
      needTags: false,
    },
  ];
  const cz = (sentence: string, answer: string) => ({ sentence, answer, accepted_answers: [], translation: "…" });
  const input = senses.map((s, k) => ({ key: `s${k}`, count: s.need, previous: s.previous, savedTranslation: null }));
  const out = qi.cleanOutput({
    items: [
      {
        key: "s0",
        clozes: [cz("毎朝パンを___。", "食べる"), cz("昨日寿司を___。", "食べた"), cz("毎朝パンを___", "食べる")],
        compose: { prompt: "아침 식사", model_answer: "朝ご飯を食べる。" },
      },
      {
        key: "s1",
        clozes: [
          cz("Tiene un ___ clave.", "papel"), // 이미 있는 문장
          cz("no blank", "papel"),
          cz("El ___ del ___ es difícil.", "papel"),
          cz("Su ___ es importante.", "papel"),
          cz("Juega un ___ central.", "papel"),
          cz("Acepta su ___.", "papel"), // 달라고 한 2개를 넘음
        ],
        compose: { prompt: "역할", model_answer: "…" },
      },
      { key: "s7", clozes: [] },
    ],
  }, input);
  const rows = buildAiRows(senses, out);
  assertEquals(rows.map((r) => [r.sense_id, r.type, r.prompt.n]), [
    ["s-a", "cloze_ai", 0],
    ["s-a", "cloze_ai", 1],
    ["s-a", "compose_ai", undefined],
    ["s-b", "cloze_ai", 3],
    ["s-b", "cloze_ai", 4],
  ]);
  assertEquals(rows[0].accepted_answers, ["食べる", "たべる"]);
  assertEquals(rows[1].accepted_answers, ["食べた"], "활용형에는 읽기를 넣지 않음");
  assertEquals(qi.filled({ sentence: "Cuesta ___.", answer: "$1" }), "Cuesta $1.");
});

Deno.test("빈칸 앞말과 맞지 않는 다른 정답은 뺀다", () => {
  const cloze = {
    sentence: "Arrête de ___ ton frère !",
    answer: "faire peur à",
    accepted_answers: ["faire peur à", "effrayer", "terrifier"],
    translation: "…",
  };
  const sense = { key: "s0", count: 1, previous: [], savedTranslation: null };
  const [out] = qi.cleanOutput({ items: [{ key: "s0", clozes: [cloze] }] }, [sense], "fr");
  assertEquals(out.clozes[0].accepted_answers, ["faire peur à", "terrifier"]);
});

Deno.test("정답이 빈칸 옆에 한 번 더 나오면 버린다", () => {
  const rep = (sentence: string, answer: string) => qi.repeatsAtBlank({ sentence, answer });
  assertEquals(rep("医者は薬の量を___に決めた。", "慎重に"), true);
  assertEquals(rep("最後まで___でください。", "諦めないで"), true);
  assertEquals(rep("Use a pen ___ of a pencil.", "instead of"), true);
  assertEquals(rep("___ el frío, sale a correr.", "A pesar del"), true);
  assertEquals(rep("We often ___ our phones until we lose them.", "take our phones for granted"), true);
  assertEquals(rep("医者は薬の量を___決めた。", "慎重に"), false);
  assertEquals(rep("Use a pen ___ a pencil.", "instead of"), false);
  assertEquals(rep("___ frío, sale a correr.", "A pesar del"), false);
  assertEquals(rep("I ___.", "give up"), false);
});

Deno.test("정답에 든 대명사가 빈칸 뒤에 또 나오면 버린다", () => {
  const rep = (lang: string, sentence: string, answer: string) => qi.repeatsPronoun(lang, { sentence, answer });
  assertEquals(rep("es", "Antes de empezar, ___ me las tijeras.", "pásame"), true);
  assertEquals(rep("es", "Cuando termines, ___ la hoja al profesor.", "pásala"), true);
  assertEquals(rep("es", "Quiero ___ la casa.", "comprarla"), true);
  assertEquals(rep("en", "He will ___ it.", "lap it up"), true);
  assertEquals(rep("es", "Por favor, ___ la sal.", "pásame"), false);
  assertEquals(rep("es", "Ella ___ la lengua.", "habla"), false);
  assertEquals(rep("es", "¿Te ___ la cabeza?", "duele"), false);
  assertEquals(rep("en", "The crowd ___, it seems.", "lapped it up"), false);
});

Deno.test("여러 낱말 표현인데 정답이 전혀 다른 말이면 버린다", () => {
  const off = qi.unrelatedAnswer;
  assertEquals(off("en", "shrug off", "get to you"), true);
  assertEquals(off("en", "take for granted", "took for granted"), false);
  assertEquals(off("en", "might be cooked", "cooked"), false);
  assertEquals(off("es", "ir de compras", "vamos de compras"), false);
  assertEquals(off("es", "echar una mano", "Échame una mano"), false);
  assertEquals(off("fr", "se renseigner", "renseigne-toi"), false);
  assertEquals(off("en", "go", "went"), false); // 한 낱말은 불규칙 활용이 있어 보지 않는다
  assertEquals(off("ja", "気 が する", "思う"), false);

  const cloze = (sentence: string, answer: string) => ({ sentence, answer, accepted_answers: [], translation: "…" });
  const [out] = qi.cleanOutput(
    {
      items: [{
        key: "s0",
        clozes: [
          cloze("Don't let their comments ___.", "get to you"),
          cloze("I try to ___ rude comments.", "shrug off"),
        ],
      }],
    },
    [{ key: "s0", expression: "shrug off", count: 5, previous: [], savedTranslation: null }],
    "en",
  );
  assertEquals(out.clozes.map((c) => c.answer), ["shrug off"]);
});

Deno.test("quiz_items_v10: 작문의 모범 답안에 배우는 표현을 쓰라고 한다", () => {
  const input = { targetLang: "en", nativeLang: "ko", level: "B1", tags: false, senses: [], saved: [] };
  assert(qi.buildSystem({ ...input, compose: true }).includes("must contain the expression itself"));
  assert(!qi.buildSystem({ ...input, compose: false }).includes("model_answer"));
});

Deno.test("quiz_items_v10: 빈칸의 정답은 배우는 표현이고, 비슷한 말은 accepted_answers로만 받는다", () => {
  const input = { targetLang: "en", nativeLang: "ko", level: "B1", tags: false, senses: [], saved: [], compose: false };
  const system = qi.buildSystem(input);
  assert(system.includes("the listed expression itself (inflected if needed), never a synonym"));
  assert(system.includes('a synonym may only go in "accepted_answers"'));
});

Deno.test("situationOnly: the compose prompt only describes the situation", () => {
  const cut = (prompt: string, expression: string, want: string) =>
    assertEquals(situationOnly(prompt, expression), want);
  cut("무언가 알게 된 상황입니다. '发现'을 쓰세요.", "发现", "무언가 알게 된 상황입니다.");
  cut("물컵을 달라고 부탁하는 상황입니다. 스페인어로 써 보세요.", "pasar", "물컵을 달라고 부탁하는 상황입니다.");
  cut("잔을 건네는 상황입니다. 동사 Pasar의 명령형입니다.", "pasar", "잔을 건네는 상황입니다.");
  cut(
    "친구가 편지를 쓰는 상황입니다. 직원이 자리가 없다고 말합니다.",
    "complet",
    "친구가 편지를 쓰는 상황입니다. 직원이 자리가 없다고 말합니다.",
  );
  cut("물을 부탁하는 상황입니다. 사용할 단어는 앱에 따로 표시됩니다.", "pasar", "물을 부탁하는 상황입니다.");
  cut("주말에 한 일을 한 문장 써 보세요.", "papá", "주말에 한 일을 한 문장 써 보세요.");
  cut("아빠에게 'papá'라고 부르는 상황입니다.", "papá", "아빠에게 'papá'라고 부르는 상황입니다.");
});

Deno.test("quotes in AI sentences are paired, a translation in quotes is unwrapped with its marks", () => {
  const cloze = {
    sentence: 'Are you coming?" "___, I\'ll be there.',
    answer: "ofc",
    accepted_answers: ["of course"],
    translation: '"**물론이지**, 거기 갈게."',
  };
  const [out] = qi.cleanOutput({ items: [{ key: "s0", clozes: [cloze] }] }, [{
    key: "s0",
    count: 1,
    previous: [],
    savedTranslation: null,
    expression: "ofc",
  }], "en");
  assertEquals(out.clozes[0].sentence, '"Are you coming?" "___, I\'ll be there."');
  assertEquals(out.clozes[0].translation, "물론이지, 거기 갈게.");
  assertEquals(out.clozes[0].translation_marks, [[0, 4]]);
});

Deno.test("clashesAtBlank: 전치사로 끝난 정답이 뒷말과 줄어 붙거나 겹치면 버린다", () => {
  const bad = (lang: string, sentence: string, answer: string) =>
    assertEquals(clashesAtBlank(lang, sentence, answer), true, sentence);
  const ok = (lang: string, sentence: string, answer: string) =>
    assertEquals(clashesAtBlank(lang, sentence, answer), false, sentence);
  bad("es", "No ___ del error.", "se dieron cuenta de");
  bad("es", "Vivo cerca de ___.", "el agua");
  bad("es", "Mis padres no ___ hasta la noche.", "se enteraron de");
  bad("fr", "Nous ___ une douche.", "avons besoin de");
  bad("fr", "Je ___ beaucoup.", "tiens à");
  bad("fr", "Elle ___ le nom de la rue.", "se souvient de");
  bad("fr", "Tu ___ aller au cinéma ?", "as envie de");
  bad("fr", "Cette bague, j'y ___.", "tiens à");
  ok("es", "Ella ___ la noticia.", "se enteró de");
  ok("es", "Voy a ___ mañana.", "enterarme");
  ok("fr", "J'___ le voir.", "ai envie de");
  ok("fr", "Je ___ beaucoup de choses.", "tiens à");
  ok("fr", "Il ___ la pluie.", "a peur de");
  ok("en", "I'm ___.", "tired of");
});

Deno.test("겹쳐 쓰는 것이 맞는 말은 버리지 않는다 (nous nous, 受不了了)", () => {
  const rep = (sentence: string, answer: string) => qi.repeatsAtBlank({ sentence, answer });
  assertEquals(rep("Nous ___ nos vacances.", "nous souvenons de"), false);
  assertEquals(rep("我快___了。", "受不了"), false);
  assertEquals(rep("他已经___了。", "走了"), true);
  const subject = (sentence: string, answer: string) => qi.missesSubject("fr", "se tromper de", { sentence, answer });
  assertEquals(subject("Au restaurant, ___ plat.", "nous sommes trompés de"), true);
  assertEquals(subject("Nous ___ plat.", "nous sommes trompés de"), false);
  assertEquals(subject("Il ne faut pas ___ porte.", "nous tromper de"), false);
  assertEquals(subject("Ne ___ jamais heure.", "vous trompez de"), false, "imperative");
});

Deno.test("의심스러운 다른 정답은 뺀다", () => {
  const off = (lang: string, sentence: string, answer: string, other: string) =>
    qi.doubtfulAnswer(lang, { sentence, answer }, other);
  assertEquals(off("en", "My sister ___ a magic trick.", "pulled off", "pull off"), true);
  assertEquals(off("es", "Hay ___ gente en la playa.", "apenas", "casi no hay"), true);
  assertEquals(off("es", "Ayer ___ la noticia.", "me enteré de", "me enteré"), true);
  assertEquals(off("fr", "Elle ___ porte.", "s'est trompée de", "s'est trompé de"), true);
  assertEquals(off("en", "We had to ___ the meeting.", "put off", "postpone"), false);
  assertEquals(off("en", "He ___ smoking.", "gave up", "quit"), false);
  assertEquals(off("es", "Quiero ___ la mesa.", "poner", "preparar"), false);
  // 가나로 쓴 답의 첫 글자가 앞 조사와 우연히 같은 것은 겹친 게 아니다
  assertEquals(off("ja", "昨日は___寝ました。", "早く", "はやく"), false);
  assertEquals(off("ja", "駅に___場所がある。", "荷物を預ける", "にもつをあずける"), false);
  assertEquals(off("ja", "昨日、すしを___。", "食べた", "をたべた"), true);
  assertEquals(off("ja", "会議を___進めたい。", "円滑に", "えんかつに進め"), true);
});

Deno.test("먼저 쓴 온전한 문장과 다른 빈칸은 버린다", () => {
  const clozes = (full: string | undefined, sentence: string, answer: string) =>
    qi.cleanOutput(
      { items: [{ key: "s0", clozes: [{ full, sentence, answer, accepted_answers: [], translation: "뜻" }] }] },
      [{ key: "s0", count: 1, previous: [], savedTranslation: null, expression: "echar de menos" }],
      "es",
    )[0].clozes.length;
  assertEquals(clozes("La echo de menos cada día.", "La ___ cada día.", "echo de menos"), 1);
  assertEquals(clozes("La echo de menos cada día.", "___ cada día.", "Echo de menos"), 0);
  assertEquals(clozes(undefined, "La ___ cada día.", "echo de menos"), 1);
});
