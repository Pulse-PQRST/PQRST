import { deepStrictEqual as assertEquals } from "node:assert";
import { cleanGrammar } from "./common.ts";

Deno.test("cleanGrammar: indefinite articles are dropped, el/la is kept", () => {
  assertEquals(cleanGrammar({ article: "le/un" }).article, "le");
  assertEquals(cleanGrammar({ article: "un/l'" }).article, "l'");
  assertEquals(cleanGrammar({ article: "l'/un/le" }).article, "l'");
  assertEquals(cleanGrammar({ article: "el/la" }).article, "el/la");
  assertEquals(cleanGrammar({ article: "la" }).article, "la");
});

Deno.test("cleanGrammar: the plural is kept without its article", () => {
  const is = (given: string, want: string) => assertEquals(cleanGrammar({ plural: given }).plural, want);
  is("les poêles", "poêles");
  is("Las aguas", "aguas");
  is("lesiones", "lesiones");
  is("eaux", "eaux");
});

Deno.test("cleanGrammar: only the article is kept when the model adds an explanation", () => {
  const is = (given: string, want: string | undefined) => assertEquals(cleanGrammar({ article: given }).article, want);
  is("el (el agua, las aguas)", "el");
  is("el / la", "el/la");
  is("la mesa", "la");
  is("l'eau", "l'");
  is("l’", "l’");
  is("La", "La");
  is("masculine", undefined);
  is("lago", undefined);
  assertEquals("article" in cleanGrammar({ article: "none", gender: "m" }), false);
});

Deno.test("cleanGrammar: a Japanese verb class that the reading settles is corrected", () => {
  const is = (reading: string | null, given: string, want: string) =>
    assertEquals(cleanGrammar({ verb_class: given }, reading).verb_class, want);
  is("のみすぎる", "godan", "ichidan");
  is("くれる", "godan", "ichidan");
  is("はたらく", "ichidan", "godan");
  is("きまる", "ichidan", "godan");
  is("はしる", "godan", "godan"); // いる·える 앞은 그대로
  is("たべる", "ichidan", "ichidan");
  is("よやくする", "irregular", "irregular");
  is("くる", "irregular", "irregular");
  is("たべます", "ichidan", "ichidan");
  is(null, "ichidan", "ichidan");
  assertEquals("verb_class" in cleanGrammar({}, "かく"), false);
});
