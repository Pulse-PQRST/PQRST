// public/ + partials/ → dist/. 환경변수로 config.js를 만든다 (Vercel의 빌드 명령)
//   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY — 필수. 둘 다 공개 값
//   APK_URL — Android APK 주소. 없으면 '준비 중'으로 보인다
//   PRIVACY_URL — 개인정보처리방침 주소. 없으면 링크를 뺀다
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key, APK_URL: apk = "", PRIVACY_URL: privacy = "" } = process.env;
const stop = (m) => {
  console.error(m);
  process.exit(1);
};
if (!url || !key) stop("SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY 환경변수가 필요해요");
if (!key.startsWith("sb_publishable_")) stop("publishable 키(sb_publishable_…)를 넣어야 해요");
for (const [name, v] of [["APK_URL", apk], ["PRIVACY_URL", privacy]]) {
  if (v && !/^https:\/\/[^\s"<>]+$/.test(v)) stop(`${name}은 https:// 주소여야 해요`);
}

const here = (p) => new URL(p, import.meta.url);
const partial = (name) => readFileSync(here(`./partials/${name}.html`), "utf8").trim();
const link = (v) => v.replaceAll("&", "&amp;");

const APK = apk
  ? `<a class="big" href="${link(apk)}">APK 내려받기</a>`
  : `<button class="big" type="button" disabled>APK 준비 중</button>`;
const PRIVACY = privacy ? ` <a href="${link(privacy)}">개인정보처리방침</a>` : "";

const video = (_, phone, file, alt) =>
  `<picture${phone === "both" ? "" : ` class="${phone}"`}><source media="(prefers-reduced-motion: reduce)" srcset="/media/${file}_dark_still.webp">` +
  `<img src="/media/${file}_dark.webp" width="960" height="840" loading="lazy" alt="${alt}"></picture>`;

function render(page) {
  const html = readFileSync(here(`./public/${page}.html`), "utf8")
    .replace(/<!--#get-app([\s\S]*?)\|\|([\s\S]*?)-->/, (_, ios, android) =>
      partial("get-app").replace("<!--#ios-->", () => ios.trim()).replace("<!--#android-->", () => android.trim()))
    .replace(/<!--#video (\w+) (\w+) (.+?)-->/g, video)
    .replace("<!--#head-->", () => partial("head"))
    .replace("<!--#header-->", () => partial("header").replace(`href="/${page}"`, `href="/${page}" aria-current="page"`))
    .replace("<!--#footer-->", () => partial("footer"))
    .replace("<!--#phone-buttons-->", () => partial("phone-buttons"))
    .replace("<!--#apk-->", () => APK)
    .replace("<!--#privacy-->", () => PRIVACY);
  if (html.includes("<!--#")) stop(`${page}.html에 채우지 못한 자리가 있어요`);
  return html;
}

const out = here("./dist/");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(here("./public/"), out, { recursive: true });
for (const page of ["index", "install", "guide", "contact"]) writeFileSync(new URL(`${page}.html`, out), render(page));
writeFileSync(
  new URL("config.js", out),
  `window.PULLIN_CONFIG = ${JSON.stringify({ supabaseUrl: url.replace(/\/$/, ""), publishableKey: key })};\n`,
);
if (!apk) console.warn("APK_URL이 없어서 Android 버튼이 '준비 중'으로 보여요");
console.log("dist/ ready");
