import assert from "node:assert/strict";
import { retryRefusal } from "./retry.ts";

const now = Date.parse("2026-12-27T12:00:00Z");
const cap = (status: string, over = {}) => ({
  status,
  created_at: "2026-12-27T11:00:00Z",
  analysis_started_at: "2026-12-27T11:59:00Z",
  image_path: "u/a.png",
  reviewed_at: null,
  dismissed_at: null,
  ...over,
});
const retry = (c: ReturnType<typeof cap>) => retryRefusal(c, { newImage: false, now });
const recrop = (c: ReturnType<typeof cap>) => retryRefusal(c, { newImage: true, now });
const old = { analysis_started_at: "2026-12-27T11:57:59Z" };

Deno.test("다시 시도: 실패했거나 2분 넘게 멈춘 분석만", () => {
  assert.equal(retry(cap("failed")), null);
  assert.equal(retry(cap("analyzing", old)), null);
  assert.equal(retry(cap("analyzing", { analysis_started_at: null })), null, "옛 행은 만든 때로 본다");
  for (const s of ["analyzing", "done", "duplicate"]) {
    assert.deepEqual(retry(cap(s)), { error: "not_retryable", status: s });
  }
});

Deno.test("영역 다시 지정: 스크린샷이고 분석 중이 아닐 때 (멈춘 것은 됨)", () => {
  for (const c of [cap("failed"), cap("done"), cap("analyzing", old)]) assert.equal(recrop(c), null);
  assert.deepEqual(recrop(cap("analyzing")), { error: "not_retryable", status: "analyzing" });
  assert.deepEqual(recrop(cap("done", { image_path: null })), { error: "not_an_image_capture" });
});

Deno.test("지웠거나 검토를 끝낸 글은 다시 분석하지 않는다", () => {
  assert.deepEqual(retry(cap("failed", { reviewed_at: "x" })), { error: "already_reviewed" });
  assert.deepEqual(recrop(cap("done", { dismissed_at: "x", image_path: null })), { error: "already_reviewed" });
});
