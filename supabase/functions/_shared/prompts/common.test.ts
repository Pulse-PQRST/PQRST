import { deepStrictEqual as assertEquals } from "node:assert";
import { cleanGrammar } from "./common.ts";

Deno.test("cleanGrammar: indefinite articles are dropped, el/la is kept", () => {
  assertEquals(cleanGrammar({ article: "le/un" }).article, "le");
  assertEquals(cleanGrammar({ article: "un/l'" }).article, "l'");
  assertEquals(cleanGrammar({ article: "l'/un/le" }).article, "l'");
  assertEquals(cleanGrammar({ article: "el/la" }).article, "el/la");
  assertEquals(cleanGrammar({ article: "la" }).article, "la");
});
