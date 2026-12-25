// 기본 덱 만들기: supabase/decks의 txt(표현·뜻)와 json(예문) → 검사 → 마이그레이션 SQL
//   deno run -A --config supabase/functions/capture/deno.json supabase/scripts/build-decks.ts <명령>
//     words <언어>              표현만 검사 (개수, 품사 섞기, 주제끼리 중복, 읽기, 성)
//     check [언어] [덱]         표현과 예문을 모두 검사. 문제가 있으면 종료 코드 1
//     sql <언어> <출력 파일>    마이그레이션 만들기. 검사를 통과해야 쓴다
//   파일: 주제 없는 덱은 decks/<언어>.txt·json, 주제 덱은 decks/<언어>/<주제>.txt·json
//   txt 한 줄: 품사|표현|뜻|(ja·zh 읽기, es·fr 명사 성)|(ja 활용, fr 관사를 직접 정할 때)
//   json: [{level, expression, sentences: 6개, compose}]. 뜻과 품사는 txt에서 읽는다
//   ja 요미가나: <덱>.readings.json = {"난이도|표현": 문장 6개의 [[낱말, 읽기], …]}. 빈칸을 채운 문장의 한자 낱말을 모두 적는다
//   translation 안의 **는 정답에 해당하는 자리다: "부산 가는 **표**가 필요해요." 위치만 translation_marks로 넣는다
//   표현마다 문장 6개: 첫 문장은 '저장한 문장' 자리, 나머지 5개는 익숙해진 뒤 나오는 새 문장
//   내용은 Claude Code 세션에서 만들고 다른 에이전트가 검토했다 (docs/onboarding-topics.md §4.4)
import { fileURLToPath } from "node:url";
import { annotate, blankFurigana } from "../functions/_shared/furigana.ts";
import { parseMarks } from "../functions/_shared/marks.ts";
import { acceptedWithReading, hasHan, looseKey, normalizeExpression } from "../functions/_shared/text.ts";
import * as qi from "../functions/_shared/prompts/quiz_items_v5.ts";

const LANGS = ["en", "es", "fr", "ja", "zh"];
const TOPICS = ["daily", "travel", "work", "media", "exam"];
const LEVELS = ["A1", "A2", "B1", "B2"];
const SENTENCES = 6;
const DIR = fileURLToPath(new URL("../decks/", import.meta.url));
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
  topic: string;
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

const path = (lang: string, topic: string) => `${DIR}${topic === "general" ? lang : `${lang}/${topic}`}`;

/** 프랑스어 관사: 모음과 묵음 h 앞은 l'. 유음 h(le héros)는 txt에 직접 적는다 */
function frenchArticle(expression: string, gender: string): string {
  return /^[aeiouh]/.test(looseKey(expression)) ? "l'" : gender === "m" ? "le" : "la";
}

const EL_FEMININE = new Set(["agua", "hambre", "arma", "área", "aula", "alma", "águila", "ala", "ancla", "habla"]);

function parse(lang: string, topic: string): Word[] {
  const out: Word[] = [];
  let level = "";
  let position = 0;
  for (const line of Deno.readTextFileSync(`${path(lang, topic)}.txt`).split("\n")) {
    if (line.startsWith("## ")) {
      level = line.slice(3).trim();
      position = 0;
    } else if (line.trim() && !line.startsWith("#")) {
      const [p, expression, meaning, x, y] = line.split("|").map((s) => s.trim());
      if (!POS[p] || !expression || !meaning) throw new Error(`${lang}/${topic}: ${line}`);
      const grammar: Record<string, string> = {};
      if (lang === "es" && x) {
        grammar.gender = x;
        // 강세 있는 a로 시작하는 여성 명사는 el을 쓴다
        grammar.article = x === "m" || EL_FEMININE.has(expression) ? "el" : "la";
      }
      if (lang === "fr" && p === "n" && x) {
        grammar.gender = x;
        grammar.article = y || frenchArticle(expression, x);
      }
      if (lang === "ja" && y) grammar[p === "v" ? "verb_class" : "adj_class"] = y;
      out.push({
        lang,
        topic,
        level,
        position: position++,
        expression,
        meaning,
        pos: POS[p],
        kind: p === "p" ? "phrase" : p === "i" ? "idiom" : "word",
        reading: lang === "ja" || lang === "zh" ? x || null : null,
        grammar,
      });
    }
  }
  return out;
}

/** 첫 글자가 바뀌는 불규칙 동사 */
const IRREGULAR = new Set(["tenir à", "ir", "ser", "haber", "go", "be", "aller", "s'en aller", "être", "avoir"]);

/** 자동 검사 — 이상한 문장이면 이유, 괜찮으면 null */
function problem(w: Word, c: qi.Cloze): string | null {
  const full = qi.filled(c);
  if (/[가-힣]/.test(full)) return "문장에 한글";
  if (!/[가-힣]/.test(c.translation)) return "번역에 한글 없음";
  if (/___/.test(c.translation)) return "번역에 빈칸";
  if (c.translation.includes("*")) return "번역의 ** 표시가 잘못됨";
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
    // 프랑스어는 s'appeler → m'appelle, l'eau처럼 앞말이 아포스트로피로 붙는다
    const first = looseKey(w.expression.replace(/^(se |s['’])/, ""))[0];
    if (!c.answer.split(/[\s'’]+/).some((x) => looseKey(x)[0] === first) && !IRREGULAR.has(w.expression)) {
      return "정답이 표현과 다름";
    }
  } else {
    const words = w.expression.split(/\s+/).map((x) => looseKey(x).slice(0, 2)).filter((x) => x.length > 1);
    if (!words.some((x) => answer.includes(x)) && !IRREGULAR.has(w.expression)) return "정답이 표현과 다름";
  }
  return null;
}

const id = (w: { level: string; expression: string }) => `${w.level}|${w.expression}`;

function readReadings(topic: string): Record<string, [string, string][][]> {
  try {
    return JSON.parse(Deno.readTextFileSync(`${path("ja", topic)}.readings.json`));
  } catch (e) {
    if (e instanceof Deno.errors.NotFound) return {};
    throw e;
  }
}

/** txt의 순서·뜻에 json의 문장을 붙인다. 문장이 없는 표현은 빈 채로 */
function cards(lang: string, topic: string): Card[] {
  const json: Pick<Card, "level" | "expression" | "sentences" | "compose">[] = JSON.parse(
    Deno.readTextFileSync(`${path(lang, topic)}.json`),
  );
  const readings = lang === "ja" ? readReadings(topic) : {};
  const have = new Map(json.map((c) => [id(c), c]));
  const none = { sentences: [], compose: { prompt: "", model_answer: "" } };
  return parse(lang, topic).map((w) => {
    const c = have.get(id(w)) ?? none;
    const sentences = c.sentences.map((raw, i) => {
      // 짝이 안 맞으면 **를 그대로 두어 검사에서 잡는다
      const t = parseMarks(raw.translation);
      const s = t.ok ? { ...raw, translation: t.text, ...(t.marks.length ? { translation_marks: t.marks } : {}) } : raw;
      const words = readings[id(w)]?.[i];
      if (!words) return s;
      const furigana = annotate(qi.filled(s), words.map(([text, reading]) => ({ text, reading })));
      return { ...s, furigana: furigana ?? [{ text: qi.filled(s) }] };
    });
    return { ...w, sentences, compose: c.compose };
  });
}

/** 표현 목록의 문제. seen은 같은 언어의 다른 주제 덱에서 이미 나온 표현 */
function wordProblems(words: Word[], seen: Map<string, string>): string[] {
  const out: string[] = [];
  const { lang, topic } = words[0] ?? { lang: "?", topic: "?" };
  const at = (w: Word) => `${lang}/${topic} ${id(w)}`;
  for (const level of LEVELS) {
    const deck = words.filter((w) => w.level === level);
    const name = `${lang}/${topic} ${level}`;
    const single = deck.filter((w) => w.kind === "word").length;
    if (deck.length !== 30) out.push(`${name}: ${deck.length}개 (30개여야 함)`);
    if (single < 10) out.push(`${name}: 단어 ${single}개 (10개 이상)`);
    if (deck.length - single < 5) out.push(`${name}: 어구·숙어 ${deck.length - single}개 (5개 이상)`);
    // 주제를 여러 개 고르면 앞쪽만 뽑히니 앞 6개에 품사를 섞는다
    const head = deck.slice(0, 6);
    if (topic !== "general") {
      if (head.filter((w) => w.pos === "noun").length > 3) out.push(`${name}: 앞 6개에 명사가 3개를 넘음`);
      if (!head.some((w) => w.kind !== "word")) out.push(`${name}: 앞 6개에 어구·숙어가 없음`);
    }
  }
  for (const w of words) {
    const key = normalizeExpression(w.expression);
    const before = seen.get(key);
    if (before) out.push(`${at(w)}: ${before}에도 있음`);
    else seen.set(key, `${topic} ${w.level}`);
    if ((lang === "ja" || lang === "zh") && !w.reading) out.push(`${at(w)}: 읽기 없음`);
    if ((lang === "es" || lang === "fr") && w.pos === "noun" && !["m", "f"].includes(w.grammar.gender)) {
      out.push(`${at(w)}: 성 없음`);
    }
    if (!/[가-힣]/.test(w.meaning)) out.push(`${at(w)}: 뜻이 한국어가 아님`);
  }
  return out;
}

const MAX_WORDS: Record<string, number> = { A1: 9, A2: 14, B1: 18, B2: 22 };
const MAX_CHARS: Record<string, number> = { A1: 18, A2: 28, B1: 38, B2: 48 };

/** 길이와 관사 — GUIDE.md §2의 기준보다 조금 넉넉하게 본다. 기준이 생기기 전에 만든 덱에는 쓰지 않는다 */
function styleProblem(c: Card, s: { sentence: string; answer: string; accepted_answers: string[] }): string | null {
  const full = s.sentence.replace("___", s.answer);
  const long = c.lang === "ja" || c.lang === "zh"
    ? [...full].length > MAX_CHARS[c.level]
    : full.split(/\s+/).length > MAX_WORDS[c.level];
  if (long) return "난이도에 비해 긴 문장";
  if (!s.accepted_answers.includes(s.answer)) return "accepted_answers에 정답이 없음";
  const article = c.lang === "en" ? s.sentence.match(/\b(an?) ___/i)?.[1].toLowerCase() : null;
  // 소리는 글자로 다 알 수 없어서 정답과 첫 글자 종류가 다른 것만 잡는다
  const vowel = (w: string) => /^[aeiou]/i.test(w);
  if (article && s.accepted_answers.some((a) => vowel(a) !== vowel(s.answer))) return "관사와 안 맞는 다른 답";
  return null;
}

function cardProblems(all: Card[]): string[] {
  const out: string[] = [];
  for (const c of all) {
    const at = `${c.lang}/${c.topic} ${id(c)}`;
    if (c.sentences.length !== SENTENCES) out.push(`${at}: 문장 ${c.sentences.length}개`);
    if (new Set(c.sentences.map((s) => looseKey(qi.filled(s)))).size !== c.sentences.length) {
      out.push(`${at}: 같은 문장`);
    }
    if (!c.compose?.prompt || !c.compose?.model_answer) out.push(`${at}: 작문 문제 없음`);
    for (const s of c.sentences) {
      // 아직 만들지 않은 덱은 넘어가고, 만든 것은 한자를 빠짐없이 덮어야 한다 (sql은 모두 있어야 함)
      const missed = s.furigana?.filter((x) => !x.reading && hasHan(x.text)).map((x) => x.text);
      if (missed?.length) out.push(`${at}: 읽기 없는 한자 ${missed.join(" ")} — ${qi.filled(s)}`);
      const p = s.sentence.split("___").length !== 2
        ? "빈칸이 하나가 아님"
        : problem(c, s) ?? (c.topic === "general" && c.lang !== "fr" ? null : styleProblem(c, s));
      if (p) out.push(`${at}: ${p} — ${s.sentence} [${s.answer}]`);
    }
  }
  return out;
}

function report(problems: string[]) {
  for (const p of problems) console.log(p);
  console.log(problems.length ? `문제 ${problems.length}개` : "문제 없음");
  if (problems.length) Deno.exit(1);
}

/** 주제 덱끼리만 중복을 막는다. general과는 겹쳐도 된다 */
function words(lang: string): string[] {
  const seen = new Map<string, string>();
  return TOPICS.flatMap((topic) => wordProblems(parse(lang, topic), seen));
}

function check(langs: string[], decks: string[]): string[] {
  return langs.flatMap((lang) => {
    const seen = new Map<string, string>();
    return decks.flatMap((topic) => {
      const all = cards(lang, topic);
      return [...wordProblems(all, topic === "general" ? new Map() : seen), ...cardProblems(all)];
    });
  });
}

/** 첫 문장은 플래시카드 예문으로도 나와서 채운 문장의 것도 넣는다 (add_deck) */
function furiganaColumns(s: qi.Cloze, i: number) {
  const furigana = blankFurigana(s.furigana, s.sentence);
  const full = i === 0 && s.furigana?.some((x) => x.reading) ? s.furigana : null;
  return { ...(furigana ? { furigana } : {}), ...(full ? { furigana_full: full } : {}) };
}

/** 프랑스어 문장부호 앞의 공백은 줄이 바뀌지 않는 공백으로 (? 하나만 다음 줄로 넘어가지 않게) */
const frenchSpaces = (s: string) => s.replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");

/** general은 en·es·zh가 20261222130100에 이미 있어서 빼고, fr과 ja(요미가나를 붙여 다시)는 같이 넣는다 */
function sql(lang: string, out: string) {
  const decks = lang === "fr" || lang === "ja" ? ["general", ...TOPICS] : TOPICS;
  const bad = check([lang], decks);
  if (lang === "ja") {
    for (const topic of decks) {
      const none = cards(lang, topic).flatMap((c) => c.sentences).filter((s) => !s.furigana).length;
      if (none) bad.push(`ja/${topic}: 요미가나 없는 문장 ${none}개`);
    }
  }
  for (const topic of decks) {
    const none = cards(lang, topic).flatMap((c) => c.sentences).filter((s) => !s.translation_marks).length;
    if (none) bad.push(`${lang}/${topic}: 번역에 ** 표시가 없는 문장 ${none}개`);
  }
  if (bad.length) return report(bad);
  const rows = decks.flatMap((topic) => cards(lang, topic)).map((c) => ({
    lang: c.lang,
    level: c.level,
    topic: c.topic,
    position: c.position,
    expression: c.expression,
    meaning: c.meaning,
    pos: c.pos,
    kind: c.kind,
    reading: c.reading,
    grammar: c.grammar,
    sentences: c.sentences.map((s, i) => ({
      sentence: c.lang === "fr" ? frenchSpaces(s.sentence) : s.sentence,
      answer: s.answer,
      accepted: [
        ...new Set([...acceptedWithReading(s.answer, [c.expression], c.reading), ...s.accepted_answers]),
      ],
      translation: s.translation,
      translation_marks: s.translation_marks,
      ...furiganaColumns(s, i),
    })),
    compose: c.compose,
  }));
  const lines = rows.map((r) => JSON.stringify(r)).join(",\n");
  if (lines.includes("$deck$")) throw new Error("$deck$");
  Deno.writeTextFileSync(
    out,
    `-- 주제별 덱 내용 (${lang}, ${rows.length}개). supabase/scripts/build-decks.ts가 supabase/decks에서 만든 파일이라 손으로 고치지 않는다
insert into public.deck_cards (lang, level, topic, position, expression, meaning, pos, kind, reading, grammar, sentences, compose)
select lang, level, topic, position, expression, meaning, pos, kind, reading, grammar, sentences, compose
  from jsonb_to_recordset($deck$[
${lines}
]$deck$::jsonb) as x(lang text, level text, topic text, position smallint, expression text, meaning text, pos text, kind text,
                     reading text, grammar jsonb, sentences jsonb, compose jsonb)
on conflict (lang, level, topic, position) do update set
  expression = excluded.expression, meaning = excluded.meaning, pos = excluded.pos, kind = excluded.kind,
  reading = excluded.reading, grammar = excluded.grammar, sentences = excluded.sentences, compose = excluded.compose;
`,
  );
  console.log(`${out} ${rows.length}개`);
}

const [cmd, lang, arg] = Deno.args;
if (cmd === "words" && lang) report(words(lang));
else if (cmd === "check") report(check(lang ? [lang] : LANGS, arg ? [arg] : ["general", ...TOPICS]));
else if (cmd === "sql" && lang && arg) sql(lang, arg);
else console.log("words <언어> | check [언어] [덱] | sql <언어> <파일>");
