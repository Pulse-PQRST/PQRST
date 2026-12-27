import assert from "node:assert/strict";
import { HttpError, json, withErrors } from "./http.ts";

const read = async (r: Response) => [r.status, await r.json()];

Deno.test("withErrors: 정상 응답은 그대로, HttpError는 그 상태와 코드로", async () => {
  assert.deepEqual(await read(await withErrors("x", () => Promise.resolve(json(202, { ok: 1 })))), [202, { ok: 1 }]);
  const res = await withErrors("x", () => Promise.reject(new HttpError(409, "already_saved")));
  assert.deepEqual(await read(res), [409, { error: "already_saved" }]);
});

Deno.test("withErrors: 다른 오류는 내용을 숨기고 500, 로그에는 함수 이름과 함께 남긴다", async () => {
  const lines: string[] = [];
  const original = console.error;
  console.error = (x: string) => lines.push(x);
  try {
    const res = await withErrors("define", () => Promise.reject(new Error("비밀")));
    assert.deepEqual(await read(res), [500, { error: "internal" }]);
  } finally {
    console.error = original;
  }
  assert.deepEqual(lines.map((x) => JSON.parse(x)), [{ fn: "define", error: "Error: 비밀" }]);
});
