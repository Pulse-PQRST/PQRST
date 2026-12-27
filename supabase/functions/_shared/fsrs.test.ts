import { deepStrictEqual as assertEquals } from "node:assert";
import { emptyCardRow } from "./fsrs.ts";

Deno.test("empty card matches DB defaults (state 0, reps 0)", () => {
  const c = emptyCardRow();
  assertEquals([c.state, c.reps, c.lapses, c.stability, c.difficulty, c.learning_steps], [0, 0, 0, 0, 0, 0]);
});
