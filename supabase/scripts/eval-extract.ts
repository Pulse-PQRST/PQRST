// 추출 프롬프트 비교 — DB·Edge Function 없이 Anthropic API를 바로 불러 후보 목록을 찍는다
//   4·5차 피드백 사례(숙어 아닌 묶음, 적게 뽑기, 팁, 기본형, 줄임말, 난이도 일관성)를 넣어 두었다
//   set -a; . supabase/functions/.env; set +a
//   deno run --allow-net --allow-env --allow-read supabase/scripts/eval-extract.ts [프롬프트 모듈 경로] [이미지 …]
//     프롬프트 모듈 기본값: functions/_shared/prompts/extract_v5.ts (buildSystem·buildUserText·SCHEMA·cleanOutput을 내보내는 파일)
//     이미지(.png·.jpg)를 주면 스크린샷 사례로 같이 돌린다
//   환경변수: ANTHROPIC_API_KEY(필수), EVAL_EFFORT(기본 high), EVAL_LEVEL(기본 B1), EVAL_ONLY(사례 이름 일부)
import { callClaude, type ContentBlock, type Effort } from "../functions/_shared/anthropic.ts";

const modPath = Deno.args[0] && !/\.(png|jpe?g|webp)$/i.test(Deno.args[0])
  ? new URL(Deno.args[0], `file://${Deno.cwd()}/`).href
  : new URL("../functions/_shared/prompts/extract_v5.ts", import.meta.url).href;
const images = Deno.args.filter((a) => /\.(png|jpe?g|webp)$/i.test(a));
const mod = await import(modPath);
const key = Deno.env.get("ANTHROPIC_API_KEY");
if (!key) throw new Error("ANTHROPIC_API_KEY가 없어요");
const effort = (Deno.env.get("EVAL_EFFORT") ?? "high") as Effort;
const level = Deno.env.get("EVAL_LEVEL") ?? "B1";
const only = Deno.env.get("EVAL_ONLY");

const TEXTS: [string, string][] = [
  [
    "free-combo",
    "We're planning to launch the new feature early this month, so the team has been working late every day.",
  ],
  ["slang-en", "ts so fire icl 😭 ngl i lowkey cried at the ending fr"],
  ["slang-en-2", "bro rn i'm so cooked, finals week is lowkey taking me out 💀 imo the prof is tweaking"],
  ["base-form", "I finally made up my mind and gave him a hand with the move, even though I was running out of steam."],
  ["hash-out", "We need to hash out the details before the whole deal falls through."],
  ["hard-en", "The treaty's ratification was contingent on a few recalcitrant member states."],
  ["placate", "They tried to placate the irate customers with a perfunctory apology."],
  ["syco-sentence", "His sycophantic colleagues never dared to gainsay the CEO's quixotic schemes."],
  ["syco-alone", "sycophantic"],
  [
    "long-en",
    "When I moved to Seoul, I barely spoke any Korean. At first I relied on gestures and a translation app, which was exhausting. Over time, though, I picked up enough phrases to get by, and my neighbours were incredibly patient with me. Looking back, those awkward conversations were the best lessons I ever had.",
  ],
  ["es-neg-idiom", "La reunión fue un despropósito: nadie dio su brazo a torcer."],
  ["es-desidia", "A pesar de su aparente desidia, logró sacar adelante el proyecto a trancas y barrancas."],
  ["es-rodeos", "No te andes con rodeos y dime de una vez qué pasó con el presupuesto."],
  ["es-slang", "jaja q risa, tq mucho amiga, nos vemos finde 😘"],
  ["fr-idiom", "J'ai fini par changer d'avis."],
  ["fr-elision", "L'eau de la mer était glaciale."],
  ["ja-slang", "昨日友達と映画を見に行ったけど、マジで草生えた。めっちゃエモかった。"],
  ["zh-slang", "这家店的奶茶真的yyds，我已经连续喝了三天了，绝绝子！"],
];

interface Case {
  name: string;
  text: string | null;
  image?: { data: string; mediaType: string };
}
const cases: Case[] = TEXTS.map(([name, text]) => ({ name, text }));
for (const p of images) {
  const bytes = await Deno.readFile(p);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const mediaType = p.toLowerCase().endsWith(".png")
    ? "image/png"
    : p.toLowerCase().endsWith(".webp")
    ? "image/webp"
    : "image/jpeg";
  cases.push({ name: `img:${p.split("/").pop()}`, text: null, image: { data: btoa(s), mediaType } });
}

async function run(c: Case): Promise<string> {
  const input = {
    targetLang: "en",
    nativeLang: "ko",
    levels: { en: level, es: level, fr: level, ja: level, zh: level },
    text: c.text,
    hasImage: !!c.image,
    existing: [],
  };
  const content: ContentBlock[] = [];
  if (c.image) {
    content.push({ type: "image", source: { type: "base64", media_type: c.image.mediaType, data: c.image.data } });
  }
  content.push({ type: "text", text: mod.buildUserText(input) });
  const t0 = Date.now();
  try {
    const res = await callClaude(
      { system: mod.buildSystem(input), content, schema: mod.SCHEMA, effort, maxTokens: 16000 },
      { key: key!, model: Deno.env.get("ANTHROPIC_MODEL") || "claude-haiku-5-5", timeoutMs: 150_000 },
    );
    const ms = Date.now() - t0;
    const out = mod.cleanOutput(res.json, new Map(), "en");
    // deno-lint-ignore no-explicit-any
    const u = res.usage as any;
    const lines = [
      `## ${c.name}  (${out.language}, ${out.candidates.length}개, ${
        (ms / 1000).toFixed(1)
      }s, out ${u?.output_tokens})`,
    ];
    if (c.image) lines.push(`  source: ${out.source_text.replace(/\n/g, " / ").slice(0, 300)}`);
    // deno-lint-ignore no-explicit-any
    for (const k of out.candidates as any[]) {
      const flag = k.recommended ? "R" : k.is_easy ? "e" : "-";
      const head = `${k.expression}${k.base_form ? ` [${k.base_form}]` : ""}`;
      // deno-lint-ignore no-explicit-any
      const senses = k.senses.map((s: any) =>
        `${s.in_context ? "*" : ""}${s.meaning} ${s.cefr ?? "?"}${s.reading ? ` (${s.reading})` : ""}${
          Object.keys(s.grammar).length ? ` ${JSON.stringify(s.grammar)}` : ""
        }${s.tip ? ` | tip: ${s.tip}` : ""}`
      ).join(" ; ");
      lines.push(`  ${flag} ${head} <${k.kind}/${k.pos}> ${senses}`);
    }
    if (out.warnings.length) lines.push(`  warnings: ${out.warnings.join(", ")}`);
    return lines.join("\n");
  } catch (e) {
    return `## ${c.name}  ERROR ${String(e).slice(0, 300)}`;
  }
}

// --- 숙어 판정 모드: EVAL_IDIOMS=docs/prompt-eval/idiom-labels.md (사람이 판정한 표) ---
//   숙어 → 그 표현이 phrase·idiom 후보로 묶였으면 통과. 숙어 아님 → 묶이지 않았으면 통과
//   (띄어 쓴 복합명사를 kind word 한 단어로 뽑은 것은 묶음으로 보지 않음). 애매함 → 채점 안 함
const idiomPath = Deno.env.get("EVAL_IDIOMS");
if (idiomPath) {
  const rows = (await Deno.readTextFile(idiomPath)).split("\n")
    .map((l) => l.split("|").map((x) => x.trim()))
    .filter((c) => c.length >= 6 && /^\d+$/.test(c[1]))
    .map((c) => ({ n: c[1], target: c[2], sentence: c[3], label: c[4], memo: c[5] }));
  const words = (s: string) => s.toLowerCase().replace(/[^a-z' ]/g, " ").split(/\s+/).filter(Boolean);
  const results = new Array(rows.length);
  let k = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (k < rows.length) {
      const i = k++;
      const r = rows[i];
      const input = {
        targetLang: "en",
        nativeLang: "ko",
        levels: { en: level },
        text: r.sentence,
        hasImage: false,
        existing: [],
      };
      try {
        const res = await callClaude(
          {
            system: mod.buildSystem(input),
            content: [{ type: "text", text: mod.buildUserText(input) }],
            schema: mod.SCHEMA,
            effort,
            maxTokens: 16000,
          },
          { key: key!, model: Deno.env.get("ANTHROPIC_MODEL") || "claude-haiku-5-5", timeoutMs: 150_000 },
        );
        // deno-lint-ignore no-explicit-any
        const cands = mod.cleanOutput(res.json, new Map(), "en").candidates as any[];
        const t = words(r.target);
        const hit = cands.find((c) => {
          const f = words(c.base_form ?? c.expression);
          if (f.length < 2) return false;
          const overlap = t.filter((w) => f.includes(w)).length;
          return overlap >= 2 && (t.every((w) => f.includes(w)) || f.every((w) => t.includes(w)));
        });
        const grouped = !!hit && hit.kind !== "word";
        const pass = r.label === "숙어" ? grouped : r.label === "숙어 아님" ? !grouped : null;
        const list = cands.map((c) => `${c.base_form ?? c.expression}${c.kind === "word" ? "" : `(${c.kind})`}`).join(
          ", ",
        );
        results[i] = {
          ...r,
          pass,
          line: `${pass === null ? "?" : pass ? "O" : "X"} #${r.n} ${r.target} [${r.label}] → ${list}`,
        };
      } catch (e) {
        results[i] = { ...r, pass: false, line: `E #${r.n} ${r.target} ${String(e).slice(0, 120)}` };
      }
    }
  }));
  // deno-lint-ignore no-explicit-any
  const score = (label: string) => {
    const xs = results.filter((r: any) => r.label === label);
    return `${xs.filter((r: any) => r.pass).length}/${xs.length}`;
  };
  console.log(`# 숙어 판정 ${modPath.split("/").pop()} effort=${effort} level=${level}`);
  console.log(`숙어 ${score("숙어")} · 숙어 아님 ${score("숙어 아님")}\n`);
  // deno-lint-ignore no-explicit-any
  console.log(results.map((r: any) => r.line).join("\n"));
  Deno.exit(0);
}

const todo = cases.filter((c) => !only || c.name.includes(only));
const results: string[] = new Array(todo.length);
let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < todo.length) {
    const i = next++;
    results[i] = await run(todo[i]);
  }
}));
console.log(`# ${modPath.split("/").pop()} effort=${effort} level=${level}\n`);
console.log(results.join("\n\n"));
