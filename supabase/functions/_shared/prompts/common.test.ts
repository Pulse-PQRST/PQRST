import { deepStrictEqual as assertEquals } from "node:assert";
import { cleanGrammar } from "./common.ts";

Deno.test("cleanGrammar: indefinite articles are dropped, el/la is kept", () => {
  assertEquals(cleanGrammar({ article: "le/un" }).article, "le");
  assertEquals(cleanGrammar({ article: "un/l'" }).article, "l'");
  assertEquals(cleanGrammar({ article: "l'/un/le" }).article, "l'");
  assertEquals(cleanGrammar({ article: "el/la" }).article, "el/la");
  assertEquals(cleanGrammar({ article: "la" }).article, "la");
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
