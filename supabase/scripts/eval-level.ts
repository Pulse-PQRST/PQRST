// 난이도별 추천·쉬움 판정 비교 — 학습자 레벨마다 같은 글을 넣고, 단어의 CEFR별로 '쉬움'과 '추천'이 몇 개인지 센다
//   제 레벨의 단어는 추천이어야 한다. 특히 A1이 A1 단어를 모두 아는 것으로 보면 자동 저장이 아무것도 저장하지 않는다
//   set -a; . supabase/functions/.env; set +a
//   deno run --allow-net --allow-env --allow-read --config supabase/functions/capture/deno.json supabase/scripts/eval-level.ts [프롬프트 모듈 경로]
//   환경변수: ANTHROPIC_API_KEY(필수), EVAL_LEVELS(기본 A1,A2,B1,B2), EVAL_LIST=1이면 단어도 찍는다
import { callClaude, modelFromEnv } from "../functions/_shared/anthropic.ts";

const mod = await import(
  Deno.args[0]
    ? new URL(Deno.args[0], `file://${Deno.cwd()}/`).href
    : new URL("../functions/_shared/prompts/extract_v12.ts", import.meta.url).href
);
const key = Deno.env.get("ANTHROPIC_API_KEY");
if (!key) throw new Error("ANTHROPIC_API_KEY가 없어요");
const levels = (Deno.env.get("EVAL_LEVELS") ?? "A1,A2,B1,B2").split(",");

/** 언어마다 쉬운 글, 보통 글, 어려운 글 */
const TEXTS: [string, string][] = [
  ["en", "My friend has a big dog. We walk in the park every morning."],
  ["en", "I forgot my umbrella at the office, so I borrowed one from my neighbour."],
  ["en", "The committee postponed the decision because the evidence was inconclusive."],
  ["es", "Mi hermana come una manzana y bebe agua en la cocina."],
  ["es", "Perdí el tren porque me quedé dormido y tuve que esperar una hora."],
  ["es", "El gobierno anunció medidas para frenar la subida de los precios."],
  ["fr", "Le matin, je bois un café et je mange du pain."],
  ["fr", "J'ai oublié mes clés au bureau, alors j'ai attendu mon voisin."],
  ["fr", "Le maire a repoussé la réunion faute de preuves suffisantes."],
  ["ja", "昨日は雨だったので、友達と家でゆっくり映画を見ました。"],
  ["ja", "電車が遅れて、大事な会議に間に合わなかった。"],
  ["ja", "政府は物価の上昇を抑えるための対策を発表した。"],
  ["zh", "我的朋友喜欢喝茶，我们每天一起吃饭。"],
  ["zh", "因为堵车，我差点儿没赶上飞机。"],
  ["zh", "政府宣布了一系列措施来控制物价上涨。"],
];

type Count = { n: number; easy: number; rec: number };
const CEFR = ["A1", "A2", "B1", "B2", "C1", "C2"];
const table: Record<string, Record<string, Count>> = {};
const lists: string[] = [];
/** 추천이 하나도 없는 글 */
const empty: string[] = [];

const jobs = levels.flatMap((level) => TEXTS.map(([lang, text]) => ({ level, lang, text })));
let next = 0;
await Promise.all(Array.from({ length: 10 }, async () => {
  while (next < jobs.length) {
    const { level, lang, text } = jobs[next++];
    const input = {
      targetLang: lang,
      nativeLang: "ko",
      levels: { [lang]: level },
      text,
      hasImage: false,
      existing: [],
    };
    const res = await callClaude(
      {
        system: mod.buildSystem(input),
        content: [{ type: "text", text: mod.buildUserText(input) }],
        schema: mod.SCHEMA,
        effort: "high",
        maxTokens: 24000,
        timeoutMs: 150_000,
      },
      { key, model: modelFromEnv() },
    );
    const { candidates } = mod.cleanOutput(res.json, new Map(), lang);
    for (const c of candidates) {
      const cell = (table[level] ??= {})[c.senses[0].cefr] ??= { n: 0, easy: 0, rec: 0 };
      cell.n++;
      if (c.is_easy) cell.easy++;
      if (c.recommended) cell.rec++;
    }
    // deno-lint-ignore no-explicit-any
    if (!candidates.some((c: any) => c.recommended)) empty.push(`${level} ${text}`);
    // deno-lint-ignore no-explicit-any
    const words = candidates.map((c: any) => `${c.recommended ? "+" : c.is_easy ? "-" : "?"}${c.expression}`);
    lists.push(`${level} ${lang} ${words.join(" ")}`);
  }
}));

for (const level of levels) {
  const row = CEFR.flatMap((c) => {
    const x = table[level]?.[c];
    return x ? [`${c} ${x.n}개(추천 ${x.rec}, 쉬움 ${x.easy})`] : [];
  });
  console.log(`학습자 ${level}: ${row.join(" · ")}`);
}
console.log(`추천이 없는 글 ${empty.length}/${jobs.length}${empty.length ? `\n  ${empty.sort().join("\n  ")}` : ""}`);
if (Deno.env.get("EVAL_LIST")) console.log(lists.sort().join("\n"));
