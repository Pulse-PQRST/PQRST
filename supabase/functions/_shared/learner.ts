import type { SupabaseClient } from "@supabase/supabase-js";

/** 프롬프트에 줄 사용자의 난이도와 모국어. 난이도는 그 언어의 user_languages, 없으면 profiles.level(옛 값), 그것도 없으면 A1 */
export async function loadLearner(
  admin: SupabaseClient,
  userId: string,
  lang: string,
): Promise<{ level: string; nativeLang: string }> {
  const [{ data: ul }, { data: profile }] = await Promise.all([
    admin.from("user_languages").select("level").eq("user_id", userId).eq("lang", lang).maybeSingle(),
    admin.from("profiles").select("level, native_lang").eq("id", userId).single(),
  ]);
  return { level: ul?.level ?? profile?.level ?? "A1", nativeLang: profile?.native_lang ?? "ko" };
}
