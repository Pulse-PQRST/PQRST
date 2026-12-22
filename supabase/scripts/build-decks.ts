// 기본 덱 만들기: supabase/decks/<언어>.txt(사람이 쓴 표현·뜻) → <언어>.json(예문 추가) → 마이그레이션 SQL
//   deno run -A --config supabase/functions/capture/deno.json --env-file=supabase/functions/.env supabase/scripts/build-decks.ts gen
//   (gen 자리에 review를 넣으면 문장을 하나씩 검토해 틀린 것을 지운다. 그 뒤 gen을 다시 돌리면 빈 만큼 채운다)
//   deno run -A --config supabase/functions/capture/deno.json supabase/scripts/build-decks.ts check | sql <출력 파일>
//   gen은 문장이 6개인 표현은 건너뛴다. 다시 만들려면 json에서 그 문장이나 항목을 지운다
//   표현마다 문장 6개: 첫 문장은 '저장한 문장' 자리, 나머지 5개는 익숙해진 뒤 나오는 새 문장
import { claudeFromEnv } from "../functions/_shared/anthropic.ts";
import { acceptedWithReading, hasHan, looseKey } from "../functions/_shared/text.ts";
import * as qi from "../functions/_shared/prompts/quiz_items_v2.ts";

const LANGS = ["en", "es", "ja", "zh"];
const LEVELS = ["A1", "A2", "B1", "B2"];
const SENTENCES = 6;
const DIR = new URL("../decks/", import.meta.url).pathname;
const POS: Record<string, string> = {
  n: "noun",
  v: "verb",
  a: "adjective",
  r: "adverb",
  c: "conjunction",
  p: "phrase",
  i: "idiom",
};

interface Word {
  lang: string;
  level: string;
  position: number;
  expression: string;
  meaning: string;
  pos: string;
  kind: "word" | "phrase" | "idiom";
  reading: string | null;
  grammar: Record<string, string>;
}
interface Card extends Word {
  sentences: qi.Cloze[];
  compose: { prompt: string; model_answer: string };
}

function parse(lang: string): Word[] {
  const out: Word[] = [];
  let level = "";
  let position = 0;
  for (const line of Deno.readTextFileSync(`${DIR}${lang}.txt`).split("\n")) {
    if (line.startsWith("## ")) {
      level = line.slice(3).trim();
      position = 0;
    } else if (line.trim() && !line.startsWith("#")) {
      const [p, expression, meaning, x, y] = line.split("|").map((s) => s.trim());
      if (!POS[p] || !expression || !meaning) throw new Error(`${lang}: ${line}`);
      const grammar: Record<string, string> = {};
      if (lang === "es" && x) {
        grammar.gender = x;
        // 강세 있는 a로 시작하는 여성 명사는 el을 쓴다
        grammar.article = x === "m" || expression === "agua" ? "el" : "la";
      }
      if (lang === "ja" && y) grammar[p === "v" ? "verb_class" : "adj_class"] = y;
      out.push({
        lang,
        level,
        position: position++,
        expression,
        meaning,
        pos: POS[p],
        kind: p === "p" ? "phrase" : p === "i" ? "idiom" : "word",
        reading: lang === "ja" || lang === "zh" ? x : null,
        grammar,
      });
    }
  }
  return out;
}

/** 자동 검사 — 이상한 문장이면 이유, 괜찮으면 null */
function problem(w: Word, c: qi.Cloze): string | null {
  const full = qi.filled(c);
  if (/[가-힣]/.test(full)) return "문장에 한글";
  if (!/[가-힣]/.test(c.translation)) return "번역에 한글 없음";
  if (/___/.test(c.translation)) return "번역에 빈칸";
  if (qi.repeatsAtBlank(c)) return "정답이 빈칸 옆에 겹침";
  const answer = looseKey(c.answer);
  const rest = looseKey(c.sentence);
  if (answer.length > 2 && rest.includes(answer)) return "정답이 문장에 또 나옴";
  if (w.lang === "zh" || w.lang === "ja") {
    // 한자나 가나가 하나는 겹쳐야 함 (활용해도 어간은 남음)
    const chars = [...w.expression].filter((ch) => (hasHan(w.expression) ? hasHan(ch) : true));
    if (!chars.some((ch) => c.answer.includes(ch))) return "정답이 표현과 다름";
  } else if (w.kind === "word") {
    // 불규칙 활용은 첫 글자만 같을 때가 많아 1글자만 본다. 재귀동사는 me quejo처럼 앞에 말이 붙는다
    const first = looseKey(w.expression)[0];
    if (!c.answer.split(/\s+/).some((x) => looseKey(x)[0] === first) && w.expression !== "ir") {
      return "정답이 표현과 다름";
    }
  } else {
    const words = w.expression.split(/\s+/).map((x) => looseKey(x).slice(0, 2)).filter((x) => x.length > 1);
    if (!words.some((x) => answer.includes(x))) return "정답이 표현과 다름";
  }
  return null;
}

function load(lang: string): Card[] {
  try {
    return JSON.parse(Deno.readTextFileSync(`${DIR}${lang}.json`));
  } catch {
    return [];
  }
}
const id = (w: Word) => `${w.level}|${w.expression}`;

/** txt의 순서·뜻에 json의 문장을 붙인다. 문장이 없는 표현은 빠짐 */
function cards(lang: string): Card[] {
  const have = new Map(load(lang).map((c) => [id(c), c]));
  return parse(lang).flatMap((w) => {
    const c = have.get(id(w));
    return c ? [{ ...w, sentences: c.sentences.filter((s) => !problem(w, s)), compose: c.compose }] : [];
  });
}

async function gen() {
  const claude = claudeFromEnv();
  const jobs: { lang: string; level: string; words: Word[] }[] = [];
  const done: Record<string, Card[]> = {};
  for (const lang of LANGS) {
    done[lang] = cards(lang);
    const have = new Set(done[lang].filter((c) => c.sentences.length === SENTENCES).map(id));
    for (const level of LEVELS) {
      const todo = parse(lang).filter((w) => w.level === level && !have.has(id(w)));
      for (let i = 0; i < todo.length; i += 3) jobs.push({ lang, level, words: todo.slice(i, i + 3) });
    }
  }
  console.log(`호출 ${jobs.length}번`);
  const usage = { input: 0, output: 0 };
  const save = (lang: string) =>
    Deno.writeTextFileSync(`${DIR}${lang}.json`, JSON.stringify(done[lang], null, 1) + "\n");
  const worker = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { lang, level, words } = job;
      // 몇 개는 검사에서 떨어지니 넉넉히 받는다
      const old = words.map((w) => done[lang].find((c) => id(c) === id(w)));
      const senses = words.map((w, k) => ({
        key: `s${k}`,
        expression: w.expression,
        meaning: w.meaning,
        reading: w.reading,
        count: SENTENCES - (old[k]?.sentences.length ?? 0) + 2,
        previous: old[k]?.sentences.map(qi.filled) ?? [],
      }));
      const input = { targetLang: lang, nativeLang: "ko", level, compose: true, senses };
      try {
        const res = await claude({
          system: qi.buildSystem(input),
          content: [{ type: "text", text: qi.buildUserText(input) }],
          schema: qi.buildSchema(true),
          effort: "medium",
          maxTokens: 16000,
        });
        // deno-lint-ignore no-explicit-any
        const u = res.usage as any;
        usage.input += u?.input_tokens ?? 0;
        usage.output += u?.output_tokens ?? 0;
        for (const o of qi.cleanOutput(res.json, senses)) {
          const w = words[Number(o.key.slice(1))];
          const kept = old[Number(o.key.slice(1))];
          const seen = new Set(kept?.sentences.map(qi.filled));
          const fresh = o.clozes.filter((c) => !problem(w, c) && !seen.has(qi.filled(c)));
          const ok = [...(kept?.sentences ?? []), ...fresh].slice(0, SENTENCES);
          const compose = kept?.compose ?? o.compose;
          if (ok.length < SENTENCES || !compose) {
            console.log("모자람", lang, id(w), ok.length, o.clozes.map((c) => problem(w, c)).filter(Boolean).join(","));
            continue;
          }
          done[lang] = [...done[lang].filter((c) => id(c) !== id(w)), { ...w, sentences: ok, compose }];
        }
        save(lang);
      } catch (e) {
        console.log("실패", lang, level, words.map((w) => w.expression).join(","), String(e));
      }
    }
  };
  await Promise.all(Array.from({ length: 10 }, worker));
  console.log("토큰", JSON.stringify(usage));
  for (const lang of LANGS) {
    // txt 순서로 다시 저장
    done[lang] = cards(lang);
    save(lang);
  }
  check();
}

const REVIEW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["bad"],
  properties: {
    bad: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "reason"],
        properties: { id: { type: "string" }, reason: { type: "string" } },
      },
    },
  },
};

/** 문장을 검토해 틀린 것을 json에서 지운다 */
async function review(langs: string[]) {
  const claude = claudeFromEnv();
  for (const lang of langs) {
    const all = cards(lang);
    const bad = new Set<string>();
    const jobs: Card[][] = [];
    for (let i = 0; i < all.length; i += 5) jobs.push(all.slice(i, i + 5));
    const worker = async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const list = job.map((c) => ({
          expression: c.expression,
          meaning: c.meaning,
          level: c.level,
          sentences: c.sentences.map((s, k) => ({
            id: `${c.level}|${c.expression}|${k}`,
            sentence: qi.filled(s),
            answer: s.answer,
            translation: s.translation,
          })),
        }));
        const res = await claude({
          system:
            `You are a strict native-speaker editor (language code: ${lang}) checking example sentences for Korean learners. Report ONLY sentences with a real error: ungrammatical or clearly unnatural sentence; the answer is not a form of the expression or is used in a different meaning from the given one; the Korean translation is wrong or missing part of the sentence. Do not report style preferences, or a sentence that is merely simple. Copy the id exactly. Give the reason in under 15 words. Return an empty list when all are fine.`,
          content: [{ type: "text", text: JSON.stringify(list) }],
          schema: REVIEW_SCHEMA,
          effort: "high",
          maxTokens: 16000,
        });
        for (const b of (res.json as { bad: { id: string; reason: string }[] }).bad) {
          bad.add(b.id);
          const s = list.flatMap((x) => x.sentences).find((x) => x.id === b.id);
          console.log([lang, b.id, s?.sentence, s?.translation, b.reason].join("\t"));
        }
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    for (const c of all) c.sentences = c.sentences.filter((_, k) => !bad.has(`${c.level}|${c.expression}|${k}`));
    Deno.writeTextFileSync(`${DIR}${lang}.json`, JSON.stringify(all, null, 1) + "\n");
    console.log(`== ${lang} ${bad.size}개 지움`);
  }
}

function check() {
  for (const lang of LANGS) {
    const all = cards(lang);
    const n = LEVELS.map((l) => all.filter((c) => c.level === l && c.sentences.length === SENTENCES).length);
    console.log(lang, n.join(" "));
    for (const c of all) {
      for (const s of c.sentences) {
        const p = problem(c, s);
        if (p) console.log("  ", p, id(c), s.sentence, s.answer);
      }
    }
  }
}

function sql(path: string) {
  const rows = LANGS.flatMap(cards).map((c) => ({
    lang: c.lang,
    level: c.level,
    position: c.position,
    expression: c.expression,
    meaning: c.meaning,
    pos: c.pos,
    kind: c.kind,
    reading: c.reading,
    grammar: c.grammar,
    sentences: c.sentences.map((s) => ({
      sentence: s.sentence,
      answer: s.answer,
      accepted: [
        ...new Set([...acceptedWithReading(s.answer, [c.expression], c.reading), ...s.accepted_answers]),
      ],
      translation: s.translation,
    })),
    compose: c.compose,
  }));
  if (rows.length !== 480 || rows.some((r) => r.sentences.length !== SENTENCES)) {
    throw new Error(`480개가 아님: ${rows.length}`);
  }
  const lines = rows.map((r) => JSON.stringify(r)).join(",\n");
  if (lines.includes("$deck$")) throw new Error("$deck$");
  Deno.writeTextFileSync(
    path,
    `-- 기본 덱 내용 (언어 4 × 레벨 4 × 30). supabase/scripts/build-decks.ts가 supabase/decks에서 만든 파일이라 손으로 고치지 않는다
insert into public.deck_cards (lang, level, position, expression, meaning, pos, kind, reading, grammar, sentences, compose)
select lang, level, position, expression, meaning, pos, kind, reading, grammar, sentences, compose
  from jsonb_to_recordset($deck$[
${lines}
]$deck$::jsonb) as x(lang text, level text, position smallint, expression text, meaning text, pos text, kind text,
                     reading text, grammar jsonb, sentences jsonb, compose jsonb)
on conflict (lang, level, position) do update set
  expression = excluded.expression, meaning = excluded.meaning, pos = excluded.pos, kind = excluded.kind,
  reading = excluded.reading, grammar = excluded.grammar, sentences = excluded.sentences, compose = excluded.compose;
`,
  );
  console.log(`${path} ${rows.length}개`);
}

const [cmd, arg] = Deno.args;
if (cmd === "gen") await gen();
else if (cmd === "review") await review(arg ? [arg] : LANGS);
else if (cmd === "check") check();
else if (cmd === "sql" && arg) sql(arg);
else console.log("gen | review [언어] | check | sql <파일>");
