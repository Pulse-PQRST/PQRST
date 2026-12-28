// 프롬프트·저장 코드가 같이 쓰는 것: 언어 이름, 뜻 단위 문법 정보(grammar), 기본 태그의 기준과 정리 함수

export const LANG_NAMES: Record<string, string> = {
  en: "English",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
  pt: "Portuguese",
  ja: "Japanese",
  zh: "Chinese",
  ko: "Korean",
};

/** 사용자에게 보이는 글에 쓰는 언어 이름 */
export const LANG_KO: Record<string, string> = {
  en: "영어",
  es: "스페인어",
  fr: "프랑스어",
  de: "독일어",
  it: "이탈리아어",
  pt: "포르투갈어",
  ja: "일본어",
  zh: "중국어",
};

export const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];

/** 주제 태그 — tags.key와 같다. 슬랭은 주제와 따로 붙는다 */
export const TOPICS = ["daily", "travel", "work", "media", "news"];

/** 주제마다 무엇이 드는지. 추출·새 문장·직접 입력이 같은 기준을 쓴다 (12/26 시험: 회의·마감을 적기 전에는 거의 늘 놓쳤다) */
export const TOPIC_HELP =
  `"daily": set phrases said directly to another person, such as greetings, thanks, encouragement and replies. "travel": transport, airports, hotels, ordering and paying on a trip. "work": jobs, offices, meetings, deadlines, classes and assignments. "media": shows, films, music, games and fan activity. "news": economy, politics and social issues.`;

/** '없음'이 정상인 답이어야 억지로 붙이지 않는다. 추출은 원문 전체를 보므로 문구가 조금 다르다 (extract_v14) */
export const TAG_RULES = `
- "topic": the one topic this expression belongs to, or "none". "none" is a normal answer and the right one for most everyday words. Choose a topic only if the expression itself, in this meaning, clearly belongs to it wherever it appears. Judge the expression, not its sentence: a general word saved from an airport or office sentence is still "none" (make, important, busy, although). If you hesitate, answer "none".
  ${TOPIC_HELP}
- "slang": true only if the expression is slang, an internet abbreviation or a very informal word that would look wrong in formal writing. It is separate from "topic".`;

export const TAG_SCHEMA = {
  topic: { type: "string", enum: ["none", ...TOPICS] },
  slang: { type: "boolean" },
};

/** 붙일 기본 태그의 key. 맞는 것이 없으면 [], 답이 없거나 잘못됐으면 null */
export function cleanTags(v: unknown): string[] | null {
  const { topic, slang } = (v ?? {}) as { topic?: unknown; slang?: unknown };
  if (topic !== "none" && !TOPICS.includes(topic as string)) return null;
  return [...(topic === "none" ? [] : [topic as string]), ...(slang === true ? ["slang"] : [])];
}

/** 뜻마다 붙는 문법 정보. 언어마다 쓰는 키가 다르다 (docs/schema.md 'grammar 키') */
export type Grammar = Partial<
  Record<"gender" | "article" | "plural" | "verb_class" | "adj_class" | "measure_word", string>
>;

const GRAMMAR_KEYS = ["gender", "article", "plural", "verb_class", "adj_class", "measure_word"] as const;

const INDEFINITE = new Set(["un", "una", "une", "unos", "unas", "des"]);

/** 맨 앞의 관사만 (es·fr). 모델이 가끔 설명까지 적는다: el (el agua, las aguas) → el, l'eau → l' */
const LEADING_ARTICLES = (() => {
  const one = "(?:(?:el|la|los|las|un|una|unos|unas|le|les|une|des)(?![\\p{L}'’])|l['’])";
  return new RegExp(`^${one}(?:\\s*/\\s*${one})*`, "iu");
})();

/** 모델이 관사를 여러 개 준 것 정리 (le/un → le, l'/un/le → l'). 남녀 모두 쓰는 el/la는 그대로. 관사가 아니면 빈 문자열 */
function cleanArticle(given: string): string {
  const article = given.match(LEADING_ARTICLES)?.[0] ?? "";
  if (!article.includes("/")) return article;
  const all = article.split("/").map((a) => a.trim()).filter(Boolean);
  const elided = all.find((a) => /['’]$/.test(a));
  if (elided) return elided;
  const definite = all.filter((a) => !INDEFINITE.has(a.toLowerCase()));
  return (definite.length ? definite : all).join("/");
}

/**
 * 읽는 법만 보고 확실히 아는 일본어 동사 갈래. 모델이 飲みすぎる를 5단으로 준 적이 있다. 모르면 null (いる·える 앞은 둘 다 있다)
 *   する·くる·ずる·うる는 불규칙과 5단이 섞여 있어 건드리지 않는다. ます는 사전형이 아니다
 */
function sureVerbClass(reading: string): string | null {
  if (/(?:すぎ|れ)る$/.test(reading)) return "ichidan"; // 5단에는 れる로 끝나는 말이 없다 (くれる)
  if (/ます$/.test(reading)) return null;
  if (/[うくぐすつぬぶむ]$/.test(reading)) return "godan";
  return /[あかがさざただなはばまやらわおこごそぞとどのほぼもよろ]る$/.test(reading) ? "godan" : null;
}

/** 아는 키의 빈칸 아닌 글자만 남긴다. gender는 m·f·n만, 관사는 정관사만, 값은 40자까지 */
export function cleanGrammar(v: unknown, reading?: string | null): Grammar {
  const out: Grammar = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const k of GRAMMAR_KEYS) {
    const x = (v as Record<string, unknown>)[k];
    if (typeof x === "string" && x.trim()) out[k] = x.trim().slice(0, 40);
  }
  if (out.verb_class) out.verb_class = sureVerbClass(reading ?? "") ?? out.verb_class;
  if (out.gender && !["m", "f", "n"].includes(out.gender)) delete out.gender;
  if (out.article) out.article = cleanArticle(out.article);
  if (!out.article) delete out.article;
  // 모델이 가끔 관사까지 적는다 (les poêles)
  if (out.plural) out.plural = out.plural.replace(/^(?:los|las|les|des|unos|unas)\s+/i, "");
  return out;
}

/** 사전형의 뜻에 이미 '더'가 있는 말 (meilleures의 이름은 meilleur '더 좋은'). 떼지 않는다 */
const COMPARATIVE = new Set(
  ("more most plus más less moins menos better mejor meilleur mieux worse peor pire pis mayor menor moindre " +
    "superior inferior supérieur inférieur further farther latter").split(" "),
);

/**
 * 이름이 사전형으로 바뀐 말의 뜻에서 비교와 복수를 뗀다 (better의 이름은 good인데 뜻이 '더 좋은', people은 person인데 '사람들').
 * 형용사·부사의 '더 ~'와 명사의 '~들'만. prefer '더 좋아하다', '더 이상', '아들'은 그대로
 */
export function plainGloss(meaning: string, pos: string | null, expression: string, base: string | null): string {
  if (!base || base.toLowerCase() === expression.toLowerCase() || COMPARATIVE.has(base.toLowerCase())) return meaning;
  const parts = meaning.split(/,\s*/).map((x) =>
    pos === "adjective" || pos === "adverb"
      ? x.replace(/^더 나은$/, "좋은").replace(/^(?:더|가장|제일)\s+(?!이상)(?=\S)/, "")
      : pos === "noun"
      ? x.replace(/(?<=\p{Script=Hangul})(?<!아)들$/u, "")
      : x
  );
  return [...new Set(parts)].join(", ");
}
