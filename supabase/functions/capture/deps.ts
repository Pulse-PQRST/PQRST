import type { SupabaseClient } from "@supabase/supabase-js";
import { startAnalysis } from "../_shared/analyze.ts";
import { background } from "../_shared/background.ts";
import { type CaptureDeps, DailyLimitError } from "./handler.ts";

const BUCKET = "captures";

/** supabaseAdmin(secret key, RLS 우회)로 만든 실제 의존성 */
export function createDeps(admin: SupabaseClient): CaptureDeps {
  const must = <T>(r: { data: T; error: unknown }): T => {
    if (r.error) throw r.error;
    return r.data;
  };

  return {
    async findActiveToken(tokenHash) {
      return must(
        await admin.from("capture_tokens").select("id, user_id")
          .eq("token_hash", tokenHash).is("revoked_at", null).maybeSingle(),
      );
    },
    async getTargetLang(userId) {
      const row = must(await admin.from("profiles").select("target_lang").eq("id", userId).maybeSingle());
      return row ? row.target_lang : undefined;
    },
    async findCapture(id) {
      return must(await admin.from("captures").select("user_id, status").eq("id", id).maybeSingle());
    },
    async limitReached(userId, image) {
      return must(await admin.rpc("capture_limit_reached", { p_user_id: userId, p_image: image })) === true;
    },
    async uploadImage(path, bytes, contentType) {
      must(await admin.storage.from(BUCKET).upload(path, bytes, { contentType, upsert: true }));
    },
    async removeImage(path) {
      must(await admin.storage.from(BUCKET).remove([path]));
    },
    async insertCapture(row) {
      const { error } = await admin.from("captures").insert(row);
      if (error?.message === "daily_limit") throw new DailyLimitError(); // 트리거 captures_daily_limit
      if (error) throw error;
    },
    async logEvent(userId, name, props) {
      must(await admin.from("events").insert({ user_id: userId, name, props }));
    },
    async touchToken(tokenId) {
      must(await admin.from("capture_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", tokenId));
    },
    startAnalysis: (captureId) => startAnalysis(admin, captureId),
    background: (task) => background(task, "capture"),
    newId: () => crypto.randomUUID(),
  };
}
