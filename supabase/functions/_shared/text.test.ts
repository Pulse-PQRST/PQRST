// text.ts — NFKC·글자 n-gram·looseKey(일본어 탁점)·가나·병음
import { deepStrictEqual as assertEquals, notDeepStrictEqual as assertNotEquals, ok as assert } from "node:assert";
import {
  badBlank,
  balanceQuotes,
  blankOut,
  clashesAtBlank,
  definiteArticle,
  dropNeighbors,
  joinLines,
  kataToHira,
  looseKey,
  meaningParts,
  ngrams,
  normalizeExpression,
  sameMeaning,
  straightQuotes,
  withArticle,
} from "./text.ts";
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

Deno.test("zh: only hanzi answers are correct — pinyin (with or without tones) is wrong", () => {
  assertEquals(looseKey("行"), "行");
  const accepted = ["行", "xíng"];
  assert(ruleMatch("行", accepted, "zh").ok);
  assert(!ruleMatch("xíng", accepted, "zh").ok);
  assert(!ruleMatch("xing2", accepted, "zh").ok);
  assert(!ruleMatch("xing", accepted, "zh").ok);
  assert(!ruleMatch("hang", accepted, "zh").ok);
});

Deno.test("ngrams: Chinese sentence → character n-grams find saved expressions", () => {
  const g = ngrams("我们一起学习中文吧。", 4, 400);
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
  const g = ngrams(long, 4, 400);
  assert(g.length <= 400);
  assertEquals(g[0].length, 2);
});

Deno.test("withArticle: article ending in an apostrophe joins without a space", () => {
  assertEquals(withArticle("l'", "eau"), "l'eau");
  assertEquals(withArticle("l’", "eau"), "l’eau");
  assertEquals(withArticle("la", "maison"), "la maison");
  assertEquals(withArticle(null, "eau"), "eau");
  assertEquals(withArticle(undefined, "eau"), "eau");
  assertEquals(withArticle("", "eau"), "eau");
});

Deno.test("looseKey: œ = oe, æ = ae", () => {
  assertEquals(looseKey("cœur"), looseKey("coeur"));
  assertEquals(looseKey("Œuvre"), looseKey("oeuvre"));
  assertEquals(looseKey("ex æquo"), looseKey("ex aequo"));
});

Deno.test("ngrams: French elided words also give the word after the apostrophe", () => {
  const g = ngrams("J'aime l'eau.", 4, 400);
  for (const k of ["eau", "aime", "l'eau", "j'aime", "aime l'eau"]) assert(g.includes(k), k);
  const h = ngrams("Jusqu’à ce qu’il ait envie d’aller à l’école aujourd’hui.");
  for (const k of ["à ce", "il", "envie", "aller", "école", "aujourd’hui"]) assert(h.includes(k), k);
  // aujourd'hui 안쪽은 나누지 않음
  assert(!h.includes("hui"));
  // 영어 축약은 그대로
  const e = ngrams("I don't know, it's what they'd say.");
  for (const k of ["t", "s", "d"]) assert(!e.includes(k), k);
});

Deno.test("curly apostrophe: ngrams finds both spellings, straightQuotes makes them one", () => {
  const g = ngrams("Aujourd’hui il pleut.", 4, 400);
  assert(g.includes("aujourd'hui") && g.includes("aujourd’hui"));
  assert(ngrams("L’eau est froide.", 4, 400).includes("eau"));
  assertEquals(straightQuotes("s’il vous plaît"), "s'il vous plaît");
});

Deno.test("blankOut: whole word first, not inside another word", () => {
  assertEquals(blankOut("Le bateau est sur l'eau.", "eau"), { text: "Le bateau est sur l'___.", answer: "eau" });
  assertEquals(blankOut("Dans un an, je pars.", "an"), { text: "Dans un ___, je pars.", answer: "an" });
  assertEquals(blankOut("Está en su casa.", "está"), { text: "___ en su casa.", answer: "Está" });
});

Deno.test("blankOut: never blanks part of a word, CJK has no word edges", () => {
  for (
    const [s, e] of [["Two cats.", "cat"], ["I started painting.", "art"], ["I ate at a great place.", "eat"], [
      "Je suis content.",
      "on",
    ]]
  ) assertEquals(blankOut(s, e), null);
  assertEquals(blankOut("昨日映画を見た。", "映画"), { text: "昨日___を見た。", answer: "映画" });
  assertEquals(blankOut("Hello.", "bye"), null);
});

Deno.test("blankOut: a Korean particle right after the expression is not part of the word", () => {
  assertEquals(blankOut("이건 low-hanging fruit부터 하자.", "low-hanging fruit")?.text, "이건 ___부터 하자.");
  assertEquals(blankOut("그건 deal breaker야", "deal breaker")?.text, "그건 ___야");
  assertEquals(blankOut("이 déjà vu는 뭐지", "déjà vu")?.answer, "déjà vu");
  assertEquals(blankOut("vibes가 좋다", "vibe"), null);
});

Deno.test("blankOut: Japanese kanji inside another word comes last", () => {
  assertEquals(blankOut("日本でこの本を買った。", "本"), { text: "日本でこの___を買った。", answer: "本" });
  assertEquals(blankOut("日本に行く。", "本"), { text: "日___に行く。", answer: "本" });
  assertEquals(blankOut("吃药以前", "吃"), { text: "___药以前", answer: "吃" });
});

Deno.test("blankOut: no blank when the answer shows elsewhere in the sentence", () => {
  assertEquals(blankOut("You never know what you know.", "know"), null);
  assertEquals(blankOut("Give up? Never give up!", "give up"), null);
  assertEquals(blankOut("我喜欢喝茶，他也喜欢喝咖啡。", "喜欢"), null);
  assertEquals(blankOut("You know the unknown.", "know")?.text, "You ___ the unknown.");
});

Deno.test("badBlank: AI sentences by the same rule", () => {
  assert(badBlank("It was a gr___ place.", "eat"));
  assert(badBlank("I ___ that you know.", "know"));
  assert(!badBlank("C'est l'___.", "eau"));
  assert(!badBlank("映画を___ました。", "見"));
  assert(!badBlank("日本でこの___を買った。", "本"));
});

Deno.test("clashesAtBlank: articles and elision must fit the answer", () => {
  const wrong = (lang: string, list: [string, string][]) => list.filter(([s, a]) => clashesAtBlank(lang, s, a));
  const bad: Record<string, [string, string][]> = {
    fr: [
      ["Le ___ est à dix minutes.", "hôtel"],
      ["Je réserve une chambre dans ce ___.", "hôtel"],
      ["Ne ___ pas ta clé !", "oublie"],
      ["Elle va au ___ demain.", "école"],
      ["C’est l’___ de Paul.", "maison"],
    ],
    es: [
      ["La ___ del río está limpia.", "agua"],
      ["Tengo sed y ___.", "hinchazón"],
      ["Siete o ___ días.", "ocho"],
    ],
    en: [["He gave me a ___ smile.", "awkward"], ["I need an ___ now.", "ticket"]],
  };
  const good: Record<string, [string, string][]> = {
    fr: [
      ["L’___ est à dix minutes.", "hôtel"],
      ["Le ___ du film est jeune.", "héros"],
      ["Nous partons le ___ mai.", "onze"],
      ["Prends-le ___ toi.", "avec"],
      ["Ai-je ___ mes clés ?", "oublié"],
      ["C’est un ___ calme.", "hôtel"],
      ["Le ___ est fermé.", "magasin"],
      ["Il a peur de la ___.", "hiérarchie"],
    ],
    es: [
      ["El ___ está fría.", "agua"],
      ["Las ___ del río.", "aguas"],
      ["Agua y ___.", "hielo"],
      ["¿Y ___ dónde está?", "Ignacio"],
      ["Él la ___ mucho.", "ama"],
    ],
    en: [
      ["I need an ___.", "umbrella"],
      ["She is a ___ student.", "university"],
      ["It was a ___ trip.", "one-way"],
      ["We waited for an ___.", "hour"],
      ["He needs an ___.", "MRI"],
      ["I saw a ___.", "dog"],
    ],
    ja: [["これは___です。", "傘"]],
  };
  for (const [lang, list] of Object.entries(bad)) assertEquals(wrong(lang, list), list);
  for (const [lang, list] of Object.entries(good)) assertEquals(wrong(lang, list), []);
});

Deno.test("blankOut: straight and curly apostrophes match, answer keeps the sentence's own", () => {
  assertEquals(blankOut("Il a changé d’avis.", "d'avis"), { text: "Il a changé ___.", answer: "d’avis" });
});

Deno.test("withArticle: does not repeat an article the text already has", () => {
  assertEquals(withArticle("l'", "l'eau"), "l'eau");
  assertEquals(withArticle("la", "La maison"), "La maison");
  assertEquals(withArticle("la", "lampe"), "la lampe");
});

Deno.test("normalizeExpression matches DB rule (accents kept, NFC)", () => {
  assertEquals(normalizeExpression("  PAPÁ  "), "papá");
  assertEquals(normalizeExpression("papá"), "papá");
  assertEquals(normalizeExpression("Me  quedé\ten blanco"), "me quedé en blanco");
});

Deno.test("ngrams 1..4, punctuation split", () => {
  const g = ngrams("¿Me pasas la papa, papá?");
  assert(g.includes("papá"));
  assert(g.includes("me pasas la papa"));
  assert(!g.some((x) => x.includes("?") || x.includes(",")));
});

Deno.test("looseKey ignores accents/case/spaces/punct; blankOut finds expression", () => {
  assertEquals(looseKey("Papá  "), looseKey("papa"));
  assertEquals(looseKey("a lo mejor"), looseKey("alomejor"));
  assertEquals(blankOut("Ayer me Quedé en blanco.", "quedé en blanco"), {
    text: "Ayer me ___.",
    answer: "Quedé en blanco",
  });
  assertEquals(blankOut("Nada aquí", "blanco"), null);
});

Deno.test("sameMeaning: one shared gloss is enough, similar words are not", () => {
  assert(sameMeaning("포기하다", " 포기하다 , 그만두다"));
  assert(sameMeaning("강둑·강가", "강가"));
  assert(!sameMeaning("포기하다", "그만두다"));
  assert(!sameMeaning("달리다", "운영하다"));
  assert(!sameMeaning("", ""));
  // 괄호 안의 쉼표에서는 나누지 않음
  assertEquals(meaningParts("과일(사과, 배), 열매"), ["과일(사과, 배)", "열매"]);
  assert(!sameMeaning("과일(사과, 배)", "탈것(차, 배)"));
});

Deno.test("dropNeighbors: cuts text that repeats what is next to the blank, whole words only", () => {
  assertEquals(dropNeighbors("会議を___に進める。", "えんかつに"), ["えんかつ"]);
  assertEquals(dropNeighbors("请___我一下。", "提醒我"), ["提醒"]);
  assertEquals(dropNeighbors("We had to ___ the meeting.", "to put off the meeting"), [
    "put off the meeting",
    "to put off",
    "put off",
  ]);
  // 문장을 통째로 쓴 답
  assertEquals(
    dropNeighbors("We had to ___ the meeting until next week.", "We had to put off the meeting until next week.").at(
      -1,
    ),
    "put off",
  );
  assertEquals(dropNeighbors("昨日、友達とすしを___。", "昨日、友達とすしを食べた。").at(-1), "食べた。");
  assertEquals(dropNeighbors("We had to ___ the meeting.", "put off"), []);
  assertEquals(dropNeighbors("I ___ on it.", "carry on"), ["carry"]);
  assertEquals(dropNeighbors("I ___ on it.", "salon"), []);
  assertEquals(dropNeighbors("no blank", "no"), []);
  // 줄여 쓴 관사도 낱말로 친다
  assertEquals(dropNeighbors("pendant l'___, il pleut", "l’entretien"), ["entretien"]);
  assertEquals(dropNeighbors("Il n’___ rien.", "n'oublie rien"), ["n'oublie", "oublie rien", "oublie"]);
  assertEquals(dropNeighbors("C’est l’___.", "eau"), []);
  assertEquals(dropNeighbors("I don't ___ it.", "don't like"), ["like"]);
  assertEquals(dropNeighbors("Je l’___.", "l’"), []);
});

Deno.test("definiteArticle: one article style on the card, never a wrong elision", () => {
  const is = (lang: string, article: string, word: string, want: string) =>
    assertEquals(definiteArticle(lang, article, word), want);
  is("fr", "un", "orage", "l'");
  is("fr", "le", "entretien", "l'");
  is("fr", "l’", "hôtel", "l'");
  is("fr", "un", "hôtel", "l'");
  is("fr", "le/la", "élève", "l'");
  is("fr", "une", "table", "la");
  is("fr", "un/une", "touriste", "le/la");
  is("fr", "des", "vacances", "les");
  is("fr", "le", "héros", "le");
  is("fr", "un", "héros", "un"); // 줄여 쓰는지 모르는 h
  is("fr", "un", "onze", "le");
  is("es", "una", "mesa", "la");
  is("es", "un", "agua", "el");
  is("es", "la", "agua", "el");
  is("es", "el/la", "agua", "el");
  is("es", "el/la", "turista", "el/la");
  is("en", "a", "table", "a");
});

Deno.test("joinLines: a line broken inside a sentence is joined, without a space between kanji and kana", () => {
  assertEquals(joinLines("decided to put\noff the vote \r\n until May"), "decided to put off the vote until May");
  assertEquals(joinLines("今日は早めに\n切り上げる。\nまた明日"), "今日は早めに切り上げる。また明日");
  assertEquals(joinLines("我喜欢\nNBA"), "我喜欢 NBA");
  assertEquals(joinLines("one line"), "one line");
});

Deno.test("balanceQuotes: adds the missing quote of a dialogue, unwraps a fully quoted sentence", () => {
  const same = (s: string) => assertEquals(balanceQuotes(s), s);
  assertEquals(balanceQuotes('Are you coming?" "___, I\'ll be there.'), '"Are you coming?" "___, I\'ll be there."');
  assertEquals(balanceQuotes('Can I borrow it? "___. Here you go.'), 'Can I borrow it? "___. Here you go."');
  assertEquals(balanceQuotes('___," she said.'), '"___," she said.');
  assertEquals(balanceQuotes('"**물론이지**, 거기 갈게."'), "**물론이지**, 거기 갈게.");
  assertEquals(balanceQuotes('"올 거야?" "**물론이지**, 갈게."'), '"올 거야?" "**물론이지**, 갈게."');
  same('"___," he said. "Go home."');
  same('She said "___" and left.');
  same('A 27" screen is ___.');
  same("I ___ it.");
});
