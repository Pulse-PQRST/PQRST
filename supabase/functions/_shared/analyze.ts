// capture 1건 분석: 추출 1회(high) + 필요할 때만 뜻 매칭 보조 1회(low)
//   1. 원문의 1~4단어(한자·가나는 글자) 묶음 ↔ 기존 norm_key(모든 학습 언어) → 이미 저장한 뜻 목록
//   2. 추출(prompts/extract_v13.ts) → 언어 자동 인식 + 문맥·후보·뜻. 첫 AI 문제는 저장 뒤 백그라운드(quiz_items.ts)
//      인식한 언어가 보낼 때 고른 학습 언어와 다르면 captures.lang을 바꾸고, 학습 언어에 없으면 추가(A1·자동 레벨)
//   3. norm_key가 기존 표현과 겹치는데 1에서 못 찾았던 후보만 match_v1로 다시 매칭
//   4. candidates 저장 → status
//        - 후보 없음                     → failed (no_expressions)
//        - 추천 후보가 전부 저장된 뜻    → 자동 재저장(문맥 +1, Again) → duplicate
//        - 자동 저장 켬                  → 추천 후보 자동 저장 → done
//        - 그 외                         → done (검토 탭)
import type { SupabaseClient } from "@supabase/supabase-js";
import { type CallClaude, type ContentBlock, type Effort, LlmError } from "./anthropic.ts";
import { must } from "./db.ts";
import { meteredClaude } from "./llm.ts";
import * as extract from "./prompts/extract_v13.ts";
import * as match from "./prompts/match_v1.ts";
import { ngrams, normalizeExpression, sameMeaning } from "./text.ts";
import { autoConfirm, liveSenses } from "./confirm.ts";
import { askSameSense, type MatchItem } from "./sense_match.ts";
import { ensureLearning } from "./learner.ts";
import { background } from "./background.ts";

export interface CaptureForAnalysis {
  id: string;
  user_id: string;
  lang: string;
  source: string;
  raw_text: string | null;
  image_path: string | null;
  status: string;
  /** 이번 분석의 표시. 다시 시도하면 /analyze가 새 시각으로 바꾸므로, 값이 달라졌으면 늦게 끝난 옛 분석이다 */
  analysis_started_at: string;
}

/** 분석하는 사이 다시 시도가 시작됨. 이 분석은 아무것도 남기지 않는다 */
export class SupersededError extends Error {}

export interface SavedExpression {
  expression_id: string;
  lang: string;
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
  senses: extract.SenseOut[];
  /** 제안하는 기본 태그의 key. null이면 저장 뒤 새 문장을 만들 때 고른다 */
  tags: string[] | null;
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
  /** levels: 학습 언어별 user_languages.level, level: profiles.level(옛 값 — 학습 언어가 없을 때) */
  loadProfile(
    userId: string,
  ): Promise<{ level: string; levels: Record<string, string>; native_lang: string; auto_save: boolean }>;
  /** lang이 null이면 모든 언어 (언어를 알기 전 조회) */
  findSaved(userId: string, lang: string | null, normKeys: string[]): Promise<SavedExpression[]>;
  /** 인식한 언어로 captures.lang을 바꾸고, 학습 언어에 없으면 user_languages에 추가 */
  setLanguage(userId: string, captureId: string, lang: string): Promise<void>;
  loadImage(path: string): Promise<{ data: string; mediaType: string }>;
  claude: CallClaude;
  /** run(analysis_started_at)을 주면 그 분석이 아직 유효할 때만 넣는다. 아니면 SupersededError */
  insertCandidates(rows: CandidateInsert[], run?: string): Promise<string[]>;
  /** run을 주면 그 분석이 아직 유효할 때만 바꾼다 */
  finish(captureId: string, patch: FinishPatch, run?: string): Promise<void>;
  /** 기본 선택(원문에서 쓰인 뜻)으로 저장 — 재저장(나머지 후보는 버림)·자동 저장(나머지는 검토 탭에) */
  autoConfirm(userId: string, captureId: string, candidateIds: string[], discardOthers: boolean): Promise<void>;
  /** 아직 검토할 캡처인지. 분석하는 동안 지웠거나 검토를 끝냈으면 false */
  isOpen(captureId: string): Promise<boolean>;
  /** 이 뜻들 가운데 지금도 저장돼 있는 것 */
  liveSenses(ids: string[]): Promise<Set<string>>;
}

const ANALYSIS_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const PROMPT_VERSION = `${extract.PROMPT_VERSION}+${match.PROMPT_VERSION}`;
/** 12/13 #28에서 medium으로 내렸다가 12/19 high로 되돌림 (medium이 1건에 약 1초 빠를 뿐이라). 비교는 scripts/eval-hard-words.sh */
const EXTRACT_EFFORT: Effort = "high";
/** 생각하는 토큰까지 센다. 새 단어가 많은 300자 글이나 기사 사진은 1만~2만이 나와서, 16000이면 가끔 잘려 분석이 실패했다 */
const EXTRACT_MAX_TOKENS = 24000;
/** 사진 하나를 분석할 때 잡는 양의 어림. 다시 분석하기 전에 한도가 남았는지 볼 때 쓴다 */
export const PHOTO_BUDGET = { inputTokens: 15000, outputTokens: EXTRACT_MAX_TOKENS };

export type AnalyzeOutcome = FinishPatch["status"] | "skipped";

export async function runAnalysis(deps: AnalyzeDeps, captureId: string): Promise<AnalyzeOutcome> {
  const capture = await deps.loadCapture(captureId);
  if (!capture || capture.status !== "analyzing") return "skipped";

  const llmOutput: Record<string, unknown> = {};
  let model: string | null = null;
  const finish = (status: FinishPatch["status"], error: string | null, llm_output: unknown) =>
    deps.finish(captureId, {
      status,
      error,
      model,
      prompt_version: PROMPT_VERSION,
      llm_output,
      analyzed_at: new Date().toISOString(),
    }, capture.analysis_started_at);
  const fail = async (error: string) => {
    await finish("failed", error, Object.keys(llmOutput).length ? llmOutput : null);
    return "failed" as const;
  };

  try {
    const profile = await deps.loadProfile(capture.user_id);
    const levels = Object.keys(profile.levels).length ? profile.levels : { [capture.lang]: profile.level };

    // 1. 기존 뜻 (텍스트일 때만) — 언어를 아직 모르니 모든 언어에서
    const preSaved = capture.raw_text
      ? await deps.findSaved(capture.user_id, null, ngrams(capture.raw_text, 4, 400))
      : [];
    const existing = preSaved.flatMap((e) =>
      e.senses.map((s) => ({ sense_id: s.id, lang: e.lang, expression: e.text, meaning: s.meaning }))
    );

    const content: ContentBlock[] = [];
    if (capture.image_path) {
      const img = await deps.loadImage(capture.image_path);
      if (!ANALYSIS_IMAGE_TYPES.includes(img.mediaType)) return await fail("unsupported_image_type");
      content.push({ type: "image", source: { type: "base64", media_type: img.mediaType, data: img.data } });
    }
    const input: extract.ExtractInput = {
      targetLang: capture.lang,
      nativeLang: profile.native_lang,
      levels,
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
      maxTokens: EXTRACT_MAX_TOKENS,
      log: { fn: "analyze", promptVersion: extract.PROMPT_VERSION, ...log },
    });
    model = res.model;
    llmOutput.extract = res.json;
    const out = extract.cleanOutput(res.json, new Map(existing.map((e) => [e.sense_id, e.lang])), capture.lang);
    if (out.warnings.length) llmOutput.warnings = out.warnings;
    // 글은 읽었는데 지원 언어가 아님 → unsupported_language. 글자가 없으면(빈 화면) 그냥 no_expressions
    if (out.language === "other") return await fail(out.source_text ? "unsupported_language" : "no_expressions");
    if (!out.candidates.length) return await fail("no_expressions");
    const lang = out.language;
    if (lang !== capture.lang) {
      llmOutput.detected_language = { from: capture.lang, to: lang };
      await deps.setLanguage(capture.user_id, capture.id, lang);
    }

    const status = await storeCandidates(deps, {
      captureId: capture.id,
      userId: capture.user_id,
      candidates: out.candidates,
      lang,
      knownKeys: new Set(preSaved.filter((e) => e.lang === lang).map((e) => e.norm_key)),
      autoSave: profile.auto_save,
      llmOutput,
      log,
      run: capture.analysis_started_at,
    });

    await finish(status, null, llmOutput);
    return status;
  } catch (e) {
    if (e instanceof SupersededError) return "skipped";
    console.error(JSON.stringify({ fn: "analyze", capture_id: captureId, error: String(e) }));
    return await fail(e instanceof LlmError ? `llm_${e.code}` : "internal");
  }
}

export interface StoreInput {
  captureId: string;
  userId: string;
  candidates: extract.CandidateOut[];
  lang: string;
  /** 이미 기존 뜻을 찾아 본 norm_key (analyze는 원문 n-gram으로 미리 찾음) — 여기 없는 것만 다시 찾음 */
  knownKeys: Set<string>;
  autoSave: boolean;
  /** 사용자가 저장해 달라고 고른 표현들이다(MCP). 추천이 아닌 것도 새 표현이면 '이미 저장됨'으로 버리지 않는다 */
  requested?: boolean;
  /** match 결과를 여기에 남긴다 (captures.llm_output) */
  llmOutput: Record<string, unknown>;
  log: { userId: string; captureId: string };
  /** captures.analysis_started_at. 다시 시도할 수 있는 분석(analyze)만 준다 */
  run?: string;
}

/** storeCandidates가 쓰는 것만 */
export type StoreDeps = Pick<
  AnalyzeDeps,
  "findSaved" | "claude" | "insertCandidates" | "autoConfirm" | "isOpen" | "liveSenses"
>;

/**
 * 추출 결과(후보) 저장 — 3·4단계. analyze와 MCP save_expressions가 같이 쓴다
 *   기존 표현과 norm_key가 겹치는데 아직 매칭 안 된 뜻은 match_v1(low)로 다시 매칭 → candidates 저장 → 재저장·자동 저장
 */
export async function storeCandidates(deps: StoreDeps, input: StoreInput): Promise<FinishPatch["status"]> {
  // 3. 활용형 때문에 놓친 기존 표현 → 보조 매칭 (low)
  const keys = input.candidates.map((c) => normalizeExpression(c.base_form ?? c.expression));
  const missedKeys = [...new Set(keys.filter((k) => !input.knownKeys.has(k)))];
  const postSaved = missedKeys.length ? await deps.findSaved(input.userId, input.lang, missedKeys) : [];
  if (postSaved.length) {
    const byKey = new Map(postSaved.map((e) => [e.norm_key, e]));
    const items: MatchItem[] = [];
    input.candidates.forEach((c, ci) => {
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
      // 뜻을 맞추지 못했다고 뽑은 표현까지 버리지 않는다
      const m = await askSameSense(deps.claude, items, input.log);
      if (m) input.llmOutput.match = m.json;
      for (const [key, senseId] of m?.found ?? []) {
        const [ci, si] = key.split(":").map(Number);
        const c = input.candidates[ci];
        if (c.senses.some((s) => s.matched_sense_id === senseId)) continue;
        c.senses[si].matched_sense_id = senseId;
      }
      // AI가 못 물어봤거나(한도) 놓쳤어도 글자가 같은 뜻은 저장할 때 합쳐진다(confirm). 여기서도 '이미 저장됨'으로 본다
      for (const { key, meaning, saved } of items) {
        const [ci, si] = key.split(":").map(Number);
        const { senses } = input.candidates[ci];
        if (senses[si].matched_sense_id) continue;
        const same = saved.find((x) =>
          sameMeaning(x.meaning, meaning) && !senses.some((s) => s.matched_sense_id === x.sense_id)
        );
        if (same) senses[si].matched_sense_id = same.sense_id;
      }
    }
  }

  const rows: CandidateInsert[] = input.candidates.map((c, i) => ({
    capture_id: input.captureId,
    user_id: input.userId,
    position: i,
    expression: c.expression,
    base_form: c.base_form,
    kind: c.kind,
    pos: c.pos,
    recommended: c.recommended,
    is_easy: c.is_easy,
    senses: c.senses,
    tags: c.tags,
    context_sentence: c.context_sentence || null,
    context_translation: c.context_translation,
    context_truncated: c.context_truncated,
    origin: "ai",
  }));
  const ids = await deps.insertCandidates(rows, input.run);

  const recommended = ids.filter((_, i) => rows[i].recommended);
  const target = recommended.length && !input.requested ? recommended : ids;
  const matched = (id: string) =>
    rows[ids.indexOf(id)].senses.flatMap((s) => (s.in_context && s.matched_sense_id ? [s.matched_sense_id] : []));
  // 분석하는 동안 지운 뜻은 저장된 것이 아니다. 자동으로 되살리지 않고 검토에서 고르게 한다
  const hits = target.flatMap(matched);
  const live = hits.length ? await deps.liveSenses(hits) : new Set<string>();
  const removed = (id: string) => matched(id).some((s) => !live.has(s));
  const allDuplicate = target.every((id) => matched(id).some((s) => live.has(s)));
  const fresh = recommended.filter((id) => !removed(id));

  let status: FinishPatch["status"] = "done";
  // 분석하는 동안 지운 글의 표현이 저장되지 않게. 후보는 남지만 지운 글이라 화면에 나오지 않는다
  if ((allDuplicate || input.autoSave) && !(await deps.isOpen(input.captureId))) return status;
  if (allDuplicate) {
    await deps.autoConfirm(input.userId, input.captureId, target, true);
    status = "duplicate";
  } else if (input.autoSave && fresh.length) {
    await deps.autoConfirm(input.userId, input.captureId, fresh, false);
  }
  return status;
}

// --- 실제 의존성 (service role) ---
function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * 키를 주소 길이에 맞춰 나눈다. 키는 주소에 실리고 한글·한자는 한 글자가 9자로 늘어나서,
 * 개수로 나누면 네 낱말씩 묶는 한국어 글에서 주소가 1만 자를 넘는다
 */
export function chunkKeys(keys: string[], max = 4000): string[][] {
  const out: string[][] = [];
  let size = Infinity;
  for (const key of keys) {
    const n = encodeURIComponent(key).length + 9; // 따옴표 둘과 쉼표
    if (size + n > max) {
      out.push([]);
      size = 0;
    }
    out[out.length - 1].push(key);
    size += n;
  }
  return out;
}

export function createAnalyzeDeps(admin: SupabaseClient, claude: CallClaude = meteredClaude(admin)): AnalyzeDeps {
  return {
    async loadCapture(id) {
      return must(
        await admin.from("captures").select(
          "id, user_id, lang, source, raw_text, image_path, status, analysis_started_at",
        )
          .eq("id", id).maybeSingle(),
      );
    },
    async loadProfile(userId) {
      const p = must(
        await admin.from("profiles").select("level, native_lang, auto_save").eq("id", userId).single(),
      ) as {
        level: string;
        native_lang: string;
        auto_save: boolean;
      };
      const ul = must(
        await admin.from("user_languages").select("lang, level").eq("user_id", userId),
      ) as { lang: string; level: string }[];
      return { ...p, levels: Object.fromEntries(ul.map((x) => [x.lang, x.level])) };
    },
    async findSaved(userId, lang, normKeys) {
      if (!normKeys.length) return [];
      const found = await Promise.all(
        chunkKeys(normKeys).map(async (keys) => {
          let q = admin.from("expressions")
            .select("id, lang, text, norm_key, senses(id, meaning, deleted_at)")
            .eq("user_id", userId).is("deleted_at", null).in("norm_key", keys);
          if (lang) q = q.eq("lang", lang);
          return must(await q);
        }),
      );
      const rows = found.flat() as {
        id: string;
        lang: string;
        text: string;
        norm_key: string;
        senses: { id: string; meaning: string; deleted_at: string | null }[];
      }[];
      return rows.map((r) => ({
        expression_id: r.id,
        lang: r.lang,
        text: r.text,
        norm_key: r.norm_key,
        senses: r.senses.filter((s) => !s.deleted_at).map((s) => ({ id: s.id, meaning: s.meaning })),
      })).filter((r) => r.senses.length);
    },
    async setLanguage(userId, captureId, lang) {
      must(await admin.from("captures").update({ lang }).eq("id", captureId).eq("user_id", userId));
      await ensureLearning(admin, userId, lang);
    },
    async loadImage(path) {
      const blob = must(await admin.storage.from("captures").download(path)) as Blob;
      return { data: toBase64(new Uint8Array(await blob.arrayBuffer())), mediaType: blob.type || "image/jpeg" };
    },
    claude,
    async insertCandidates(rows, run) {
      const data = must(await admin.from("candidates").insert(rows).select("id, position")) as {
        id: string;
        position: number;
      }[];
      if (run) {
        // 다시 시도(/analyze)는 analysis_started_at을 바꾼 다음 검토 전 후보를 지운다. 넣은 뒤에 확인하므로 어느 쪽이 먼저여도 하나만 남는다
        const cap = must(
          await admin.from("captures").select("status, analysis_started_at").eq("id", rows[0].capture_id).maybeSingle(),
        ) as { status: string; analysis_started_at: string } | null;
        if (cap?.status !== "analyzing" || cap.analysis_started_at !== run) {
          must(await admin.from("candidates").delete().in("id", data.map((d) => d.id)));
          throw new SupersededError();
        }
      }
      return rows.map((r) => data.find((d) => d.position === r.position)!.id);
    },
    async finish(captureId, patch, run) {
      let q = admin.from("captures").update(patch).eq("id", captureId).eq("status", "analyzing");
      if (run) q = q.eq("analysis_started_at", run);
      must(await q);
    },
    async isOpen(captureId) {
      const c = must(
        await admin.from("captures").select("reviewed_at, dismissed_at").eq("id", captureId).maybeSingle(),
      ) as { reviewed_at: string | null; dismissed_at: string | null } | null;
      return !!c && !c.reviewed_at && !c.dismissed_at;
    },
    liveSenses: (ids) => liveSenses(admin, ids),
    async autoConfirm(userId, captureId, candidateIds, discardOthers) {
      await autoConfirm(admin, userId, captureId, { candidateIds, discardOthers }, {
        claude, // 새 뜻의 첫 AI 문제 — 분석 상태를 먼저 끝내도록 백그라운드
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
