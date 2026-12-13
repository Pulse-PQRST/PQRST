// capture 1건 분석 — Claude Haiku 5.5 (effort medium, #28) 1회 + 필요할 때만 뜻 매칭 보조 1회(low) (plan.md §3, schema.md §3)
//
//   1. 원문의 1~4단어(ja·zh는 글자) 묶음 ↔ 기존 norm_key → 이미 저장한 뜻 목록
//   2. 추출 프롬프트(prompts/extract_v2.ts)에 원문/이미지 + 레벨 + 기존 뜻 → 문맥·후보·뜻(난이도·문법·읽기·팁)
//      첫 AI 문제는 여기서 만들지 않음 — 저장 뒤 백그라운드 (#28, _shared/quiz_items.ts)
//   3. 추출 후 norm_key가 기존 표현과 겹치는데 1에서 못 찾았던 후보만 match_v1(low)로 다시 매칭
//   4. candidates 저장 → status
//        - 후보 없음                     → failed (no_expressions) — 검토 탭에서 다시 시도·직접 입력
//        - 추천 후보가 전부 저장된 뜻    → 자동 재저장(문맥 +1, Again) → duplicate (F7 "이미 저장된 표현이에요.")
//        - 자동 저장 켬                  → 추천 후보 자동 저장 → done
//        - 그 외                         → done (검토 탭)
//   실패하면 failed + error. 다시 시도는 /analyze (functions/analyze).
import type { SupabaseClient } from "@supabase/supabase-js";
import { type CallClaude, type ContentBlock, type Effort, LlmError } from "./anthropic.ts";
import { meteredClaude } from "./llm.ts";
import * as extract from "./prompts/extract_v2.ts";
import * as match from "./prompts/match_v1.ts";
import { ngrams, normalizeExpression } from "./text.ts";
import { confirmCandidates } from "./confirm.ts";
import { background } from "./background.ts";

export interface CaptureForAnalysis {
  id: string;
  user_id: string;
  lang: string;
  source: string;
  raw_text: string | null;
  image_path: string | null;
  status: string;
}

export interface SavedExpression {
  expression_id: string;
  text: string;
  norm_key: string;
  senses: { id: string; meaning: string }[];
}

export interface CandidateInsert {
  capture_id: string;
  user_id: string;
  position: number;
  expression: string;
  base_form: string | null;
  kind: string | null;
  pos: string | null;
  recommended: boolean;
  is_easy: boolean;
  /** schema.md §8: [{meaning, reading, cefr, grammar, tip, in_context, matched_sense_id}] */
  senses: extract.SenseOut[];
  context_sentence: string | null;
  context_translation: string | null;
  context_truncated: boolean;
  origin: "ai";
}

export interface FinishPatch {
  status: "done" | "failed" | "duplicate";
  error: string | null;
  model: string | null;
  prompt_version: string;
  llm_output: unknown;
  analyzed_at: string;
}

export interface AnalyzeDeps {
  loadCapture(id: string): Promise<CaptureForAnalysis | null>;
  /** 레벨은 캡처 언어의 user_languages.level, 없으면 profiles.level (마이그레이션 v2, plan.md §12-C) */
  loadProfile(userId: string, lang: string): Promise<{ level: string; native_lang: string; auto_save: boolean }>;
  findSaved(userId: string, lang: string, normKeys: string[]): Promise<SavedExpression[]>;
  loadImage(path: string): Promise<{ data: string; mediaType: string }>;
  claude: CallClaude;
  insertCandidates(rows: CandidateInsert[]): Promise<string[]>;
  finish(captureId: string, patch: FinishPatch): Promise<void>;
  /** 기본 선택(원문에서 쓰인 뜻)으로 저장 — 재저장(나머지 후보는 버림)·자동 저장(나머지는 검토 탭에) */
  autoConfirm(userId: string, captureId: string, candidateIds: string[], discardOthers: boolean): Promise<void>;
}

export const ANALYSIS_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const PROMPT_VERSION = `${extract.PROMPT_VERSION}+${match.PROMPT_VERSION}`;
/** #28 ②: high → medium. 놓친 단어·틀린 뜻이 늘면 high로 되돌림 (eval-hard-words.sh로 비교) */
export const EXTRACT_EFFORT: Effort = "medium";

export type AnalyzeOutcome = FinishPatch["status"] | "skipped";

export async function runAnalysis(deps: AnalyzeDeps, captureId: string): Promise<AnalyzeOutcome> {
  const capture = await deps.loadCapture(captureId);
  if (!capture || capture.status !== "analyzing") return "skipped";

  const llmOutput: Record<string, unknown> = {};
  let model: string | null = null;
  const fail = async (error: string) => {
    await deps.finish(captureId, {
      status: "failed",
      error,
      model,
      prompt_version: PROMPT_VERSION,
      llm_output: Object.keys(llmOutput).length ? llmOutput : null,
      analyzed_at: new Date().toISOString(),
    });
    return "failed" as const;
  };

  try {
    const profile = await deps.loadProfile(capture.user_id, capture.lang);

    // 1. 기존 뜻 (텍스트일 때만 미리 조회)
    const preSaved = capture.raw_text
      ? await deps.findSaved(capture.user_id, capture.lang, ngrams(capture.raw_text, 4, 400, capture.lang))
      : [];
    const existing = preSaved.flatMap((e) =>
      e.senses.map((s) => ({ sense_id: s.id, expression: e.text, meaning: s.meaning }))
    );

    // 2. 추출
    const content: ContentBlock[] = [];
    if (capture.image_path) {
      const img = await deps.loadImage(capture.image_path);
      if (!ANALYSIS_IMAGE_TYPES.includes(img.mediaType)) return await fail("unsupported_image_type");
      content.push({ type: "image", source: { type: "base64", media_type: img.mediaType, data: img.data } });
    }
    const input: extract.ExtractInput = {
      targetLang: capture.lang,
      nativeLang: profile.native_lang,
      level: profile.level,
      text: capture.raw_text,
      hasImage: !!capture.image_path,
      existing,
    };
    content.push({ type: "text", text: extract.buildUserText(input) });
    const log = { userId: capture.user_id, captureId: capture.id };
    const res = await deps.claude({
      system: extract.buildSystem(input),
      content,
      schema: extract.SCHEMA,
      effort: EXTRACT_EFFORT,
      maxTokens: 16000,
      log: { fn: "analyze", promptVersion: extract.PROMPT_VERSION, ...log },
    });
    model = res.model;
    llmOutput.extract = res.json;
    const out = extract.cleanOutput(res.json, new Set(existing.map((e) => e.sense_id)), capture.lang);
    if (out.warnings.length) llmOutput.warnings = out.warnings;
    if (!out.candidates.length) return await fail("no_expressions");

    // 3. 활용형 때문에 놓친 기존 표현 → 보조 매칭 (low)
    const preKeys = new Set(preSaved.map((e) => e.norm_key));
    const keys = out.candidates.map((c) => normalizeExpression(c.base_form ?? c.expression));
    const missedKeys = [...new Set(keys.filter((k) => !preKeys.has(k)))];
    const postSaved = missedKeys.length ? await deps.findSaved(capture.user_id, capture.lang, missedKeys) : [];
    if (postSaved.length) {
      const byKey = new Map(postSaved.map((e) => [e.norm_key, e]));
      const items: match.MatchItem[] = [];
      out.candidates.forEach((c, ci) => {
        const saved = byKey.get(keys[ci]);
        if (!saved) return;
        c.senses.forEach((s, si) => {
          if (!s.matched_sense_id) {
            items.push({
              key: `${ci}:${si}`,
              expression: c.base_form ?? c.expression,
              meaning: s.meaning,
              context: c.context_sentence ?? "",
              saved: saved.senses.map((x) => ({ sense_id: x.id, meaning: x.meaning })),
            });
          }
        });
      });
      if (items.length) {
        const m = await deps.claude({
          system: match.SYSTEM,
          content: [{ type: "text", text: match.buildUserText(items) }],
          schema: match.SCHEMA,
          effort: "low",
          maxTokens: 4000,
          log: { fn: "sense_match", promptVersion: match.PROMPT_VERSION, ...log },
        });
        llmOutput.match = m.json;
        // deno-lint-ignore no-explicit-any
        for (const r of ((m.json as any)?.matches ?? []) as { key: string; sense_id: string | null }[]) {
          const item = items.find((i) => i.key === r.key);
          if (!item || !r.sense_id || !item.saved.some((s) => s.sense_id === r.sense_id)) continue;
          const [ci, si] = r.key.split(":").map(Number);
          const c = out.candidates[ci];
          if (c.senses.some((s) => s.matched_sense_id === r.sense_id)) continue;
          c.senses[si].matched_sense_id = r.sense_id;
        }
      }
    }

    // 4. 저장
    const rows: CandidateInsert[] = out.candidates.map((c, i) => ({
      capture_id: capture.id,
      user_id: capture.user_id,
      position: i,
      expression: c.expression,
      base_form: c.base_form,
      kind: c.kind,
      pos: c.pos,
      recommended: c.recommended,
      is_easy: c.is_easy,
      senses: c.senses,
      context_sentence: c.context_sentence || null,
      context_translation: c.context_translation,
      context_truncated: c.context_truncated,
      origin: "ai",
    }));
    const ids = await deps.insertCandidates(rows);

    const recommended = ids.filter((_, i) => rows[i].recommended);
    const target = recommended.length ? recommended : ids;
    const inContextMatched = (i: number) => rows[i].senses.some((s) => s.in_context && s.matched_sense_id);
    const allDuplicate = target.every((id) => inContextMatched(ids.indexOf(id)));

    let status: FinishPatch["status"] = "done";
    if (allDuplicate) {
      await deps.autoConfirm(capture.user_id, capture.id, target, true);
      status = "duplicate";
    } else if (profile.auto_save && recommended.length) {
      await deps.autoConfirm(capture.user_id, capture.id, recommended, false);
    }

    await deps.finish(captureId, {
      status,
      error: null,
      model,
      prompt_version: PROMPT_VERSION,
      llm_output: llmOutput,
      analyzed_at: new Date().toISOString(),
    });
    return status;
  } catch (e) {
    console.error(JSON.stringify({ fn: "analyze", capture_id: captureId, error: String(e) }));
    return await fail(e instanceof LlmError ? `llm_${e.code}` : "internal");
  }
}

// ---------------------------------------------------------------------------
// 실제 의존성 (service role)
// ---------------------------------------------------------------------------
function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function createAnalyzeDeps(admin: SupabaseClient, claude: CallClaude = meteredClaude(admin)): AnalyzeDeps {
  const must = <T>(r: { data: T; error: unknown }): T => {
    if (r.error) throw r.error;
    return r.data;
  };
  return {
    async loadCapture(id) {
      return must(
        await admin.from("captures").select("id, user_id, lang, source, raw_text, image_path, status").eq("id", id)
          .maybeSingle(),
      );
    },
    async loadProfile(userId, lang) {
      const p = must(
        await admin.from("profiles").select("level, native_lang, auto_save").eq("id", userId).single(),
      ) as {
        level: string;
        native_lang: string;
        auto_save: boolean;
      };
      const ul = must(
        await admin.from("user_languages").select("level").eq("user_id", userId).eq("lang", lang).maybeSingle(),
      ) as { level: string } | null;
      return { ...p, level: ul?.level ?? p.level };
    },
    async findSaved(userId, lang, normKeys) {
      if (!normKeys.length) return [];
      const rows = must(
        await admin.from("expressions")
          .select("id, text, norm_key, senses(id, meaning, deleted_at)")
          .eq("user_id", userId).eq("lang", lang).is("deleted_at", null).in("norm_key", normKeys),
      ) as {
        id: string;
        text: string;
        norm_key: string;
        senses: { id: string; meaning: string; deleted_at: string | null }[];
      }[];
      return rows.map((r) => ({
        expression_id: r.id,
        text: r.text,
        norm_key: r.norm_key,
        senses: r.senses.filter((s) => !s.deleted_at).map((s) => ({ id: s.id, meaning: s.meaning })),
      })).filter((r) => r.senses.length);
    },
    async loadImage(path) {
      const blob = must(await admin.storage.from("captures").download(path)) as Blob;
      return { data: toBase64(new Uint8Array(await blob.arrayBuffer())), mediaType: blob.type || "image/jpeg" };
    },
    claude,
    async insertCandidates(rows) {
      const data = must(await admin.from("candidates").insert(rows).select("id, position")) as {
        id: string;
        position: number;
      }[];
      return rows.map((r) => data.find((d) => d.position === r.position)!.id);
    },
    async finish(captureId, patch) {
      must(await admin.from("captures").update(patch).eq("id", captureId).eq("status", "analyzing"));
    },
    async autoConfirm(userId, captureId, candidateIds, discardOthers) {
      await confirmCandidates(admin, userId, captureId, "default", {
        markReviewed: false,
        discardOthers,
        onlyCandidateIds: candidateIds,
        claude, // 새 뜻(자동 저장)의 첫 AI 문제 — 분석 상태를 먼저 끝내도록 백그라운드
        schedule: (task) => background(task, "quiz_items"),
      });
    },
  };
}

/** capture 함수가 응답 뒤 백그라운드로 부른다 */
export async function startAnalysis(admin: SupabaseClient, captureId: string): Promise<void> {
  const outcome = await runAnalysis(createAnalyzeDeps(admin), captureId);
  console.log(JSON.stringify({ fn: "analyze", capture_id: captureId, outcome }));
}
