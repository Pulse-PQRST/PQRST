// public/ → dist/ 복사 + 환경변수로 config.js 생성 (Vercel 등 정적 호스팅의 빌드 명령)
//   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY — 둘 다 공개 값 (앱에도 들어가는 값)
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error("SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY 환경변수가 필요해요");
  process.exit(1);
}
if (key.startsWith("sb_secret_")) {
  console.error("secret 키가 아니라 publishable 키(sb_publishable_…)를 넣어야 해요");
  process.exit(1);
}

const out = new URL("./dist/", import.meta.url);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(new URL("./public/", import.meta.url), out, { recursive: true });
// 빈칸(【 】)이 남은 처리방침은 공개하지 않는다. 동의 페이지 배포는 막지 않게 이 페이지만 뺀다
const privacy = new URL("privacy.html", out);
if (readFileSync(privacy, "utf8").replace(/<!--[\s\S]*?-->/g, "").includes("【")) {
  rmSync(privacy);
  console.warn("privacy.html에 채우지 않은 【 】가 있어서 배포에서 뺐어요");
}
writeFileSync(
  new URL("config.js", out),
  `window.PQRST_CONFIG = ${JSON.stringify({ supabaseUrl: url.replace(/\/$/, ""), publishableKey: key })};\n`,
);
console.log("dist/ ready");
