// 단어만 입력했을 때 오타를 바로잡는지, 오타가 아닌 말은 그대로 두는지 — DB 없이 Anthropic API를 바로 부른다
//   홈에서 보낸 글(extract)과 직접 입력(define) 두 경로를 같이 잰다
//   set -a; . supabase/functions/.env; set +a
//   deno run --allow-net --allow-env --allow-read --config supabase/functions/capture/deno.json supabase/scripts/eval-typo.ts
//   환경변수: ANTHROPIC_API_KEY(필수), EVAL_RUNS(기본 3), EVAL_PATH(extract·define 하나만), EVAL_ONLY(입력 일부)
import { callClaude, modelFromEnv } from "../functions/_shared/anthropic.ts";
import { define } from "../functions/_shared/define.ts";
import * as extract from "../functions/_shared/prompts/extract_v10.ts";

const key = Deno.env.get("ANTHROPIC_API_KEY");
if (!key) throw new Error("ANTHROPIC_API_KEY가 없어요");
const runs = Number(Deno.env.get("EVAL_RUNS") ?? 3);
const path = Deno.env.get("EVAL_PATH");
const only = Deno.env.get("EVAL_ONLY");

/** [언어, 입력, 저장되어야 하는 표현들(기본형이나 표현 중 하나가 맞으면 됨), 까닭] */
const CASES: [string, string, string[], string][] = [
  // 오타
  ["en", "recieve", ["receive"], "글자 순서"],
  ["en", "definately", ["definitely"], "흔한 오타"],
  ["en", "accomodate", ["accommodate"], "글자 하나 빠짐"],
  ["en", "embarassed", ["embarrassed", "embarrass"], "글자 하나 빠짐"],
  ["en", "sycophanitc", ["sycophantic"], "어려운 단어"],
  ["en", "Serendipty", ["serendipity"], "대문자로 시작"],
  ["en", "brake the ice", ["break the ice"], "숙어 속 다른 단어"],
  ["en", "peice of cake", ["piece of cake", "a piece of cake"], "숙어 속 오타"],
  ["es", "desarollo", ["desarrollo"], "글자 하나 빠짐"],
  ["es", "excelencia", ["excelencia"], "맞는 단어"],
  ["es", "bibloteca", ["biblioteca"], "글자 하나 빠짐"],
  ["es", "corazon", ["corazón"], "악센트 빠짐"],
  ["fr", "apartement", ["appartement"], "글자 하나 빠짐"],
  ["fr", "malhereusement", ["malheureusement"], "글자 하나 빠짐"],
  ["ja", "こんにちわ", ["こんにちは"], "흔한 표기 실수"],
  ["ja", "シュミレーション", ["シミュレーション"], "흔한 표기 실수"],
  ["zh", "按装", ["安装"], "흔한 글자 실수"],
  ["zh", "既使", ["即使"], "흔한 글자 실수"],
  ["en", "wierd", ["weird"], "글자 순서"],
  ["en", "procastinate", ["procrastinate"], "글자 하나 빠짐"],
  ["en", "take it for granite", ["take it for granted", "take for granted"], "숙어 속 다른 단어"],
  ["es", "nesesitar", ["necesitar"], "소리대로 적음"],
  ["fr", "language", ["language", "langage"], "영어에도 있는 단어"],
  // 오타가 아님
  ["en", "ngl", ["ngl"], "줄임말"],
  ["en", "gonna", ["gonna"], "구어"],
  ["en", "thicc", ["thicc"], "일부러 바꿔 쓴 슬랭"],
  ["en", "colour", ["colour"], "영국식"],
  ["en", "rizz", ["rizz"], "새 슬랭"],
  ["en", "gainsay", ["gainsay"], "드문 단어"],
  ["en", "loath", ["loath"], "loathe와 비슷한 맞는 단어"],
  ["en", "went", ["went"], "활용형"],
  ["es", "finde", ["finde"], "줄임말"],
  ["es", "papa", ["papa"], "papá와 다른 단어"],
  ["fr", "chelou", ["chelou"], "뒤집은 슬랭"],
  ["ja", "エモい", ["エモい"], "슬랭"],
  ["zh", "yyds", ["yyds"], "줄임말"],
];

const LEVELS = { en: "B1", es: "B1", fr: "B1", ja: "B1", zh: "B1" };
const NOTE = /오타|오기|철자|맞춤법|잘못|틀린|misspell|typo/i;
const claude = (o: Parameters<typeof callClaude>[0]) => callClaude(o, { key: key!, model: modelFromEnv() });

interface Got {
  expression: string;
  base_form: string | null;
  meaning: string;
  tip: string | null;
}

async function viaExtract(lang: string, text: string): Promise<Got | null> {
  const input = { targetLang: lang, nativeLang: "ko", levels: LEVELS, text, hasImage: false, existing: [] };
  const res = await claude({
    system: extract.buildSystem(input),
    content: [{ type: "text", text: extract.buildUserText(input) }],
    schema: extract.SCHEMA,
    effort: "high",
    maxTokens: 24000,
    timeoutMs: 150_000,
  });
  const c = extract.cleanOutput(res.json, new Map(), lang).candidates[0];
  return c && { ...c, meaning: c.senses[0].meaning, tip: c.senses[0].tip };
}

async function viaDefine(lang: string, expression: string): Promise<Got | null> {
  const r = await define(
    { expression, sentence: null, lang },
    { level: "B1", nativeLang: "ko", userId: "eval" },
    claude,
  );
  return { ...r, tip: r.details.tip ?? null };
}

const jobs = (["extract", "define"] as const).filter((p) => !path || p === path)
  .flatMap((p) => CASES.filter((c) => !only || c[1].includes(only)).map((c) => ({ p, c })));
const lines: string[] = new Array(jobs.length);
let good = 0;
let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (next < jobs.length) {
    const i = next++;
    const { p, c: [lang, text, want, why] } = jobs[i];
    let ok = 0;
    const bad = new Set<string>();
    for (let r = 0; r < runs; r++) {
      const g = await (p === "extract" ? viaExtract : viaDefine)(lang, text).catch((e) => {
        bad.add(String(e).slice(0, 80));
        return null;
      });
      // 오타면 표현부터 바른 철자여야 하고, 뜻과 팁에 오타 이야기가 없어야 한다. 오타가 아니면 표현을 그대로 둬야 한다
      const typo = !want.includes(text);
      const right = !!g &&
        (typo ? want.includes(g.expression) && !NOTE.test(`${g.meaning} ${g.tip ?? ""}`) : g.expression === text);
      if (right) ok++;
      else if (g) bad.add(`${g.expression} [${g.base_form}] ${g.meaning} | ${g.tip}`);
    }
    good += ok;
    lines[i] = `${ok === runs ? " " : "✗"} ${ok}/${runs} ${p} [${lang}] ${text} → ${want[0]} (${why})` +
      [...bad].map((b) => `\n        ${b}`).join("");
  }
}));
console.log(lines.join("\n"));
console.log(`\n맞음: ${good}/${jobs.length * runs}`);
