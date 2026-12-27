import { deepStrictEqual as assertEquals } from "node:assert";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallClaude } from "./anthropic.ts";
import { generateSentences } from "./quiz_items.ts";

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
    for (const k of ["select", "eq", "in", "update", "maybeSingle", "single"]) c[k] = () => c;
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

Deno.test("sentences: retired items do not count", async () => {
  const old = ready(5).map((q) => ({ ...q, status: "retired" }));
  const now = () => row("강둑", [...old, { type: "compose_ai", status: "retired" }]);
  assertEquals(await run([now(), now()], five), { asked: 1, clozes: 5, compose: 6 });
});

Deno.test("sentences: the answer must not show, no blank inside a word", async () => {
  const bad = ["Never ___, I said, never give up.", "They're ___s of old habits.", "We ___ at last."];
  assertEquals((await run([row("포기하다", []), row("포기하다", [])], bad)).clozes, 1);
});
