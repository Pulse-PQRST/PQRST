import type { SupabaseClient } from "@supabase/supabase-js";
import { must } from "./db.ts";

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

/** 학습 언어 목록에 없으면 끝에 넣는다. 없는 언어의 표현은 앱에서 볼 수도 풀 수도 없다 */
export async function ensureLearning(admin: SupabaseClient, userId: string, lang: string): Promise<void> {
  const have = must(
    await admin.from("user_languages").select("lang, position").eq("user_id", userId),
  ) as { lang: string; position: number }[];
  if (have.some((x) => x.lang === lang)) return;
  // 처음 보는 언어: 레벨은 A1에서 자동으로 맞추기 (온보딩 '잘 모르겠어요'와 같음)
  //   두 캡처가 동시에 같은 새 언어를 넣어도 실패하지 않게 (PK user_id·lang)
  must(
    await admin.from("user_languages").upsert({
      user_id: userId,
      lang,
      level: "A1",
      level_auto: true,
      position: have.reduce((m, x) => Math.max(m, x.position + 1), 0),
    }, { onConflict: "user_id,lang", ignoreDuplicates: true }),
  );
}
