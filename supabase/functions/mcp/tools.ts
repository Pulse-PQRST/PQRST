// MCP 도구의 동작 (SDK·zod 없이 — 테스트는 이 파일만 부른다). 도구 등록·입력 스키마는 server.ts
//   get_learner         학습자 정보 (모국어 = 뜻을 쓸 언어, 학습 언어·레벨)
//   save_expressions    Claude가 정리한 표현을 저장 — 서버는 LLM으로 다시 분석하지 않는다.
//                       extract_v14의 출력 모양으로 바꿔 같은 검사(cleanOutput)·저장(storeCandidates)을 탄다
//                       → captures(source llm_import) 1행 + candidates → 검토 목록 (자동 저장 켬이면 바로 저장)
//   get_today_review    복습할 카드 (review_due RPC, 언어 선택). 채점·FSRS 기록은 하지 않는다
import { type AnalyzeDeps, type FinishPatch, storeCandidates, type StoreDeps } from "../_shared/analyze.ts";
import { cleanOutput, SUPPORTED_LANGS } from "../_shared/prompts/extract_v14.ts";
import * as match from "../_shared/prompts/match_v1.ts";
import { straightQuotes } from "../_shared/text.ts";

export const SAVE_PROMPT_VERSION = "mcp-save-v1";
export const SOURCE_APP = "Claude";
/** captures.raw_text에 남기는 원문 길이 상한 (검토 목록에 보임) */
export const SOURCE_TEXT_MAX = 1000;
export const MAX_EXPRESSIONS = 10;

export type Lang = (typeof SUPPORTED_LANGS)[number];

/** server.ts의 zod가 모양을 확인한 입력. 내용 규칙(in_context 1개, 읽기 등)은 cleanOutput이 한 번 더 */
export interface SaveInput {
  language: Lang;
  source_text?: string | null;
  expressions: {
    expression: string;
    base_form?: string | null;
    proper_noun?: boolean;
    kind: "word" | "phrase" | "idiom";
    pos: string;
    recommended?: boolean;
    is_easy?: boolean;
    context?: { sentence: string; translation?: string | null } | null;
    senses: {
      meaning: string;
      reading?: string | null;
      cefr?: string | null;
      grammar?: Record<string, string | null> | null;
      tip?: string | null;
      in_context?: boolean;
    }[];
  }[];
}

export interface Learner {
  native_lang: string;
  target_lang: string | null;
  auto_save: boolean;
  languages: { lang: string; level: string }[];
}

export interface ToolDeps {
  /** null = profiles 행 없음 */
  loadLearner(userId: string): Promise<Learner | null>;
  insertCapture(row: {
    id: string;
    user_id: string;
    lang: string;
    source: "llm_import";
    raw_text: string;
    source_app: string;
  }): Promise<void>;
  /** 학습 언어에 없으면 A1·자동 레벨로 추가 (analyze의 setLanguage와 같음) */
  ensureLanguage(userId: string, captureId: string, lang: string): Promise<void>;
  reviewDue(lang: string | null, limit: number): Promise<unknown>;
  analyze: StoreDeps & Pick<AnalyzeDeps, "finish">;
  newId(): string;
}

/** 도구가 돌려주는 사용자 쪽 오류 — Claude가 사용자에게 그대로 설명할 수 있게 영어 문장 */
export class ToolError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

async function requireLearner(deps: ToolDeps, userId: string): Promise<Learner> {
  const learner = await deps.loadLearner(userId);
  if (!learner || !learner.target_lang) {
    throw new ToolError(
      "not_onboarded",
      "This account has not finished setup in the Pullin’ app. Ask the user to open the app and finish the first-run setup.",
    );
  }
  return learner;
}

export async function getLearner(deps: ToolDeps, userId: string) {
  const l = await requireLearner(deps, userId);
  return {
    native_language: l.native_lang,
    current_language: l.target_lang,
    languages: l.languages.map((x) => ({ language: x.lang, cefr_level: x.level })),
    supported_languages: [...SUPPORTED_LANGS],
    auto_save: l.auto_save,
  };
}

/** SaveInput → extract_v14 SCHEMA 모양 (문맥은 표현마다 하나, 같은 문장은 합침) */
export function toExtractShape(input: SaveInput) {
  const contexts: { id: string; text: string; translation: string | null; is_truncated: boolean }[] = [];
  const idOf = new Map<string, string>();
  const candidates = input.expressions.map((e) => {
    let contextId = "";
    const sentence = e.context?.sentence?.trim();
    if (sentence) {
      contextId = idOf.get(sentence) ?? "";
      if (!contextId) {
        contextId = `c${contexts.length + 1}`;
        idOf.set(sentence, contextId);
        contexts.push({
          id: contextId,
          text: sentence,
          translation: e.context?.translation ?? null,
          is_truncated: false,
        });
      }
      // 같은 문장의 번역을 뒤의 표현에만 적기도 한다
      const same = contexts.find((c) => c.id === contextId);
      if (same && !same.translation?.trim()) same.translation = e.context?.translation ?? null;
    }
    return {
      context_id: contextId,
      expression: e.expression,
      proper_noun: e.proper_noun ?? false,
      base_form: e.base_form ?? null,
      kind: e.kind,
      pos: e.pos,
      // 사용자가 저장해 달라고 한 것이라 기본은 추천
      recommended: e.recommended ?? !e.is_easy,
      is_easy: e.is_easy ?? false,
      senses: e.senses.map((s) => ({
        meaning: s.meaning,
        reading: s.reading ?? null,
        cefr: s.cefr ?? null,
        grammar: s.grammar ?? {},
        tip: s.tip ?? null,
        in_context: s.in_context ?? false,
        matched_sense_id: null, // 기존 뜻 매칭은 서버가 (norm_key + match_v1)
      })),
    };
  });
  return { language: input.language, source_text: input.source_text ?? "", contexts, candidates };
}

/** 앞에서 max자까지. 이모지가 반으로 잘리면 DB가 받지 않는다 */
const cut = (s: string, max: number) => s.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");

/** max자를 넘으면 낱말 끝에서 자르고 '…'를 붙인다. 띄어 쓰지 않는 글은 그 자리에서 자른다 */
function shorten(s: string, max: number): string {
  if (s.length <= max) return s;
  const part = cut(s, Math.max(0, max - 1));
  const whole = /\s/.test(s[part.length]) ? part : part.replace(/\s\S{0,30}$/, "");
  return whole.trim() && `${whole.trimEnd()}…`;
}

/**
 * 검토 화면에 보일 원문. 앱은 그 아래에 문맥 문장의 번역을 보이고 원문 속 표현을 칠하므로,
 * 준 원문에 없는 문맥 문장은 뒤에 붙인다. 원문을 안 줬으면 문맥 문장들
 */
export function reviewText(sourceText: string | null | undefined, sentences: string[]): string {
  const flat = (t: string) => straightQuotes(t).toLowerCase().replace(/\s+/g, " ");
  const given = sourceText?.trim() ?? "";
  let head = shorten(given, SOURCE_TEXT_MAX);
  let tail = "";
  let missing: string[] = [];
  // 길면 준 원문을 줄이고 문맥 문장을 남긴다. 줄이면서 빠지는 문장도 뒤에 붙이므로, 더 빠지지 않을 때까지 다시 줄인다
  while (true) {
    const kept = flat(head);
    const now = sentences.filter((x) => missing.includes(x) || !kept.includes(flat(x)));
    if (now.length === missing.length) return [head, tail].filter(Boolean).join("\n");
    missing = now;
    tail = cut(missing.join("\n"), SOURCE_TEXT_MAX);
    head = shorten(given, Math.max(0, SOURCE_TEXT_MAX - tail.length - 1));
  }
}

export async function saveExpressions(deps: ToolDeps, userId: string, input: SaveInput) {
  const learner = await requireLearner(deps, userId);
  if (!(SUPPORTED_LANGS as readonly string[]).includes(input.language)) {
    throw new ToolError("unsupported_language", `Supported languages: ${SUPPORTED_LANGS.join(", ")}.`);
  }
  if (!input.expressions.length || input.expressions.length > MAX_EXPRESSIONS) {
    throw new ToolError("bad_request", `Send 1 to ${MAX_EXPRESSIONS} expressions per call.`);
  }

  const raw = toExtractShape(input);
  const out = cleanOutput(raw, new Map(), input.language, false);
  if (!out.candidates.length) throw new ToolError("no_expressions", "No usable expressions (each needs a meaning).");

  const sourceText = reviewText(input.source_text, raw.contexts.map((c) => c.text)) ||
    cut(out.candidates.map((c) => c.expression).join(", "), SOURCE_TEXT_MAX);

  const captureId = deps.newId();
  await deps.insertCapture({
    id: captureId,
    user_id: userId,
    lang: input.language,
    source: "llm_import",
    raw_text: sourceText,
    source_app: SOURCE_APP,
  });

  const llmOutput: Record<string, unknown> = { mcp_input: input };
  if (out.warnings.length) llmOutput.warnings = out.warnings;
  const finish = (status: FinishPatch["status"], error: string | null) =>
    deps.analyze.finish(captureId, {
      status,
      error,
      model: null,
      prompt_version: llmOutput.match ? `${SAVE_PROMPT_VERSION}+${match.PROMPT_VERSION}` : SAVE_PROMPT_VERSION,
      llm_output: llmOutput,
      analyzed_at: new Date().toISOString(),
    });

  let status: FinishPatch["status"];
  try {
    await deps.ensureLanguage(userId, captureId, input.language);
    status = await storeCandidates(deps.analyze, {
      captureId,
      userId,
      candidates: out.candidates,
      lang: input.language,
      knownKeys: new Set(),
      autoSave: learner.auto_save,
      requested: true,
      llmOutput,
      log: { userId, captureId },
    });
  } catch (e) {
    await finish("failed", "internal").catch(() => {});
    throw e;
  }
  await finish(status, null);

  // 자동 저장은 추천 표현만 저장한다. 추천이 하나도 없으면 모두 검토를 기다린다
  const savedNow = learner.auto_save && out.candidates.some((c) => c.recommended);
  return {
    capture_id: captureId,
    status,
    where: status === "duplicate"
      ? "All of these were already saved; their review was moved up."
      : savedNow
      ? "Saved to the library (auto-save is on). Less important ones wait in the review list."
      : "Waiting in the review list on the app's home screen. The user picks what to keep.",
    expressions: out.candidates.map((c) => ({
      expression: c.base_form ?? c.expression,
      meaning: c.senses.find((s) => s.in_context)?.meaning ?? c.senses[0].meaning,
      already_saved: c.senses.some((s) => s.in_context && s.matched_sense_id),
    })),
    warnings: out.warnings,
  };
}

export async function getTodayReview(deps: ToolDeps, userId: string, lang: Lang | null, limit: number) {
  await requireLearner(deps, userId);
  const r = await deps.reviewDue(lang, Math.max(1, Math.min(50, Math.round(limit) || 20)));
  return {
    ...(r as Record<string, unknown>),
    note:
      "Quiz the user from these cards in conversation. Answers here are not recorded in the app; the user's schedule changes only when they review in the app.",
  };
}
