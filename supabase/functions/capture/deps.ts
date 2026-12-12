import type { SupabaseClient } from "@supabase/supabase-js";
import { startAnalysis } from "../_shared/analyze.ts";
import type { CaptureDeps } from "./handler.ts";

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
    async uploadImage(path, bytes, contentType) {
      must(await admin.storage.from(BUCKET).upload(path, bytes, { contentType, upsert: true }));
    },
    async removeImage(path) {
      must(await admin.storage.from(BUCKET).remove([path]));
    },
    async insertCapture(row) {
      must(await admin.from("captures").insert(row));
    },
    async logEvent(userId, name, props) {
      must(await admin.from("events").insert({ user_id: userId, name, props }));
    },
    async touchToken(tokenId) {
      must(await admin.from("capture_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", tokenId));
    },
    startAnalysis: (captureId) => startAnalysis(admin, captureId),
    background(task) {
      const safe = task.catch((e) => console.error(JSON.stringify({ fn: "capture", background_error: String(e) })));
      // deno-lint-ignore no-explicit-any
      const runtime = (globalThis as any).EdgeRuntime;
      if (runtime?.waitUntil) runtime.waitUntil(safe);
    },
    newId: () => crypto.randomUUID(),
  };
}
