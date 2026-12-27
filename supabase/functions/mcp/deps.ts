// 실제 의존성 — 쓰기는 service role(admin, user_id를 직접 지정 — 다른 함수와 같은 방식), 복습 조회는 사용자 토큰(RLS)
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAnalyzeDeps } from "../_shared/analyze.ts";
import { must } from "../_shared/db.ts";
import { type ToolDeps, ToolError } from "./tools.ts";

export function createToolDeps(admin: SupabaseClient, asUser: SupabaseClient): ToolDeps {
  const analyze = createAnalyzeDeps(admin);
  return {
    async loadLearner(userId) {
      const p = must(
        await admin.from("profiles").select("native_lang, target_lang, auto_save").eq("id", userId).maybeSingle(),
      ) as { native_lang: string; target_lang: string | null; auto_save: boolean } | null;
      if (!p) return null;
      const languages = must(
        await admin.from("user_languages").select("lang, level").eq("user_id", userId).order("position"),
      ) as { lang: string; level: string }[];
      return { ...p, languages };
    },
    async insertCapture(row) {
      const { error } = await admin.from("captures").insert(row);
      // 트리거 captures_import_limit
      if (error?.message === "daily_limit") {
        throw new ToolError("daily_limit", "Too many saves today. The user can save again tomorrow.");
      }
      if (error) throw error;
    },
    ensureLanguage: (userId, captureId, lang) => analyze.setLanguage(userId, captureId, lang),
    async reviewDue(lang, limit) {
      return must(await asUser.rpc("review_due", { p_lang: lang, p_limit: limit }));
    },
    analyze,
    newId: () => crypto.randomUUID(),
  };
}
