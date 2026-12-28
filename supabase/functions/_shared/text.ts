// 표현 정규화 — DB의 public.normalize_expression과 같은 규칙
//   NFKC → 소문자 → 앞뒤 공백 제거 → 연속 공백 1칸. 전각·반각(Ｗ/W, ｶ/カ)은 같게, 악센트는 지우지 않는다 (papa ≠ papá).
export function normalizeExpression(s: string): string {
  return s.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
}

/** 뜻풀이를 쉼표·가운뎃점·쌍반점으로 나눈다. 괄호 안에서는 나누지 않는다. DB의 public.meaning_parts와 같은 규칙 */
export function meaningParts(meaning: string): string[] {
  return normalizeExpression(meaning).split(/[,、;·](?![^(]*\))/).map((x) => x.trim()).filter(Boolean);
}

/** 뜻풀이 중 하나라도 글자가 같으면 같은 뜻 (포기하다 = 포기하다, 그만두다). 비슷하기만 한 말은 다른 뜻으로 둔다 */
export function sameMeaning(a: string, b: string): boolean {
  const parts = new Set(meaningParts(a));
  return meaningParts(b).some((x) => parts.has(x));
}

/** 둥근 아포스트로피를 곧은 것으로 (aujourd’hui → aujourd'hui). 저장하는 표현은 곧은 것 하나로 통일한다 */
export function straightQuotes(s: string): string {
  return s.replace(/’/g, "'");
}

/**
 * AI가 쓴 문장의 큰따옴표 짝 맞추기. 대화문에서 맨 앞이나 맨 뒤 따옴표를 빼먹는 일이 있다 (Are you coming?" "___, I'll be there.)
 * 문장 전체를 감싼 따옴표는 뗀다. 둥근 따옴표와 인치 표시(5")는 건드리지 않는다
 */
export function balanceQuotes(s: string): string {
  if (!s.includes('"') || /\d"/.test(s)) return s;
  let out = "";
  let open = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '"') {
      // 연 적이 없는데 닫는 자리(앞에 글자가 붙어 있다)면 맨 앞 것이 빠졌다
      if (!open && !/(^|[\s(*—-])$/.test(s.slice(0, i))) out = `"${out}`;
      else open = !open;
    }
    out += s[i];
  }
  if (open) out += '"';
  const inner = out.slice(1, -1);
  return /^".+"$/.test(out) && !inner.includes('"') ? inner.trim() : out;
}

/**
 * 관사 + 표현. 아포스트로피로 끝나는 관사(l')는 띄지 않는다 (l'eau). 앱 lib/grammar.ts와 add_deck도 같은 규칙
 * 표현에 그 관사가 이미 있으면 다시 붙이지 않는다
 */
export function withArticle(article: string | null | undefined, text: string): string {
  if (!article) return text;
  const lead = /['’]$/.test(article) ? article : `${article} `;
  return text.toLowerCase().startsWith(lead.toLowerCase()) ? text : lead + text;
}

/** 띄어쓰기 없이 쓰는 글자(ja·zh) — 뜻 매칭 n-gram을 글자 단위로 */
const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々〆]/u;

/** 프랑스어처럼 앞말이 줄어 붙은 낱말의 앞부분 (l'eau의 l', j'aime의 j'). 영어 don't·it's는 걸리지 않는다 */
const ELISION = /^(?:[cdjlmnst]|qu|jusqu|lorsqu|puisqu)['’](?=\p{L})/u;

/**
 * 문장에서 기존 뜻 조회용 묶음을 정규화해서 돌려준다.
 *   - 띄어 쓰는 언어: 1~maxN 단어 묶음. 단어 경계는 글자·숫자·아포스트로피·하이픈 이외
 *     앞말이 줄어 붙은 낱말로 시작하는 묶음은 앞말을 뗀 것도 넣는다 (l'eau → l'eau, eau)
 *     둥근 아포스트로피가 있으면 곧은 것도 넣는다. 전에 저장한 표현에는 둥근 것이 남아 있을 수 있어서 둘 다
 *   - 한자·가나 덩어리(ja·zh): 덩어리 안에서 1~maxN 글자 묶음. 2글자 → 1글자 → 3글자 → 4글자 순으로
 *     채워서 개수 상한(limit)에 걸려도 흔한 길이부터 남김
 */
export function ngrams(text: string, maxN = 4, limit = 400): string[] {
  const norm = text.normalize("NFKC").toLowerCase();
  const out = new Set<string>();
  const runs = norm.match(/[\p{L}\p{N}'’ー々〆-]+/gu) ?? [];
  const cjkRuns: string[][] = [];
  const words: string[] = [];
  for (const r of runs) {
    if (CJK_CHAR.test(r)) cjkRuns.push([...r]);
    else words.push(r);
  }

  if (cjkRuns.length) {
    const order = [2, 1, 3, 4].filter((n) => n <= maxN);
    for (const n of order) {
      for (const chars of cjkRuns) {
        for (let i = 0; i + n <= chars.length; i++) {
          out.add(chars.slice(i, i + n).join(""));
          if (out.size >= limit) return [...out];
        }
      }
    }
  }
  for (let n = 1; n <= maxN; n++) {
    for (let i = 0; i + n <= words.length; i++) {
      const gram = words.slice(i, i + n).join(" ");
      for (const g of [straightQuotes(gram), straightQuotes(gram).replace(ELISION, ""), gram]) {
        out.add(g);
        if (out.size >= limit) return [...out];
      }
    }
  }
  return [...out];
}

/** 문장 가운데서 바뀐 줄을 잇는다 (PDF에서 복사한 글). 한자·가나 사이는 띄지 않는다. 그대로 두면 put⏎off에서 put off를 못 찾는다 */
export function joinLines(s: string): string {
  return s.replace(/\s*[\r\n]\s*/g, (_, at: number, all: string) => {
    const [before, after] = [all[at - 1] ?? "", all.slice(at).trimStart()[0] ?? ""];
    const tight = (ch: string) => CJK_CHAR.test(ch) || /[、。，！？：；「」『』（）]/.test(ch);
    return tight(before) && tight(after) ? "" : " ";
  });
}

/** 가타카나 → 히라가나 (ァ U+30A1 … ヶ U+30F6 → ぁ U+3041 …) */
export function kataToHira(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/**
 * 채점용: 악센트·대소문자·문장부호·띄어쓰기·전각/반각 차이를 무시
 *   - 결합 문자 제거는 라틴·그리스·키릴 글자에 붙은 것만 — 일본어 탁점·반탁점(U+3099·U+309A)은 남김 (が ≠ か)
 *   - œ는 oe로, æ는 ae로 (fr: cœur = coeur)
 *   - 가타카나는 히라가나로 (ja: 가나로만 쓴 답도 정답)
 *   - zh 병음은 다루지 않는다 (정답으로 받지 않음)
 */
export function looseKey(s: string): string {
  return kataToHira(
    s.normalize("NFKC")
      .normalize("NFD")
      .replace(/([\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}])\p{M}+/gu, "$1")
      .normalize("NFC"),
  )
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** 정답에 없는 악센트를 더 썼는지 (hablo에 habló). 빠졌거나 모양만 다른 것(è와 é)은 아니다. looseKey가 같은 둘을 비교한다 */
export function addsAccent(answer: string, right: string): boolean {
  const marks = (s: string) =>
    [...s.normalize("NFKC").toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/[^\p{L}\p{N}]+/gu, "")]
      .map((ch) => /\p{M}/u.test(ch.normalize("NFD")));
  const want = marks(right);
  return marks(answer).some((has, i) => has && !want[i]);
}

/** 한자가 하나라도 있는지. zh 채점은 한자로 쓴 답만 정답으로 받는다 (병음 답은 오답) */
export function hasHan(s: string): boolean {
  return /\p{Script=Han}/u.test(s);
}

/** 한글이 하나라도 있는지 */
export function hasHangul(s: string): boolean {
  return /\p{Script=Hangul}/u.test(s);
}

/** 한국어로 쓴 문장인지. 영어 문장에 한국 이름이 섞인 것은 아니다 (I met 민수). 한글 한 글자는 로마자 두 글자로 친다 */
export function mostlyHangul(s: string): boolean {
  const letters = s.match(/\p{L}/gu) ?? [];
  const hangul = letters.filter(hasHangul).length;
  return hangul > 0 && hangul * 2 >= letters.length - hangul;
}

/**
 * 빈칸 옆 글자까지 쓴 답에서 그 글자를 뗀 것들. 적게 뗀 것부터 (会議を___に + 円滑に → 円滑).
 * 앞뒤를 같이 떼므로 문장을 통째로 쓴 답도 된다. 띄어 쓰는 언어는 낱말째로만 떼고, 줄여 쓴 관사(l’)도 한 낱말로 친다
 */
export function dropNeighbors(sentence: string, answer: string): string[] {
  const [before, after] = sentence.split("___");
  if (after === undefined) return [];
  const units = (s: string) =>
    [...s.normalize("NFKC").matchAll(/[ぁ-ヿ㐀-鿿々〆]|[\p{L}\p{N}-]+['’]?/gu)].map((m) => ({
      text: m[0],
      at: m.index,
    }));
  const text = answer.normalize("NFKC");
  const a = units(text);
  const [left, right] = [units(before), units(after)];
  const same = (x: typeof a, y: typeof a) =>
    x.length === y.length && x.every((u, i) => looseKey(u.text) === looseKey(y[i].text));
  const lengths = [...a.keys()];
  const heads = lengths.filter((n) => same(a.slice(0, n), left.slice(left.length - n)));
  const tails = lengths.filter((n) => same(a.slice(a.length - n), right.slice(0, n)));
  return heads.flatMap((h) => tails.map((t) => ({ h, t })))
    .filter(({ h, t }) => h + t > 0 && h + t < a.length)
    .sort((x, y) => x.h + x.t - y.h - y.t || y.t - x.t)
    .map(({ h, t }) => text.slice(a[h].at, t ? a[a.length - t].at : undefined).trim());
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

const KANA = /[\u3041-\u3096\u30a1-\u30fa]/;
const HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff々〆]/;

/** 띄어 쓰는 언어의 글자나 숫자인지. 한자·가나는 낱말 경계를 따지지 않는다 */
const isWordChar = (ch: string | undefined) => !!ch && WORD_CHAR.test(ch) && !CJK_CHAR.test(ch);

/** 두 글자가 한 낱말로 이어지는지. 외국어에 바로 붙은 한글은 조사다 (deal breaker야, 이런 vibe가) */
const sameWord = (a: string | undefined, b: string | undefined) =>
  isWordChar(a) && isWordChar(b) && hasHangul(a!) === hasHangul(b!);

/**
 * 문장에서 표현이 낱말로 나온 자리들 (l'eau의 eau). 다른 낱말 속 글자(started의 art, cats의 cat)는 세지 않는다.
 * 일본어 한자가 다른 한자에 붙은 자리(日本의 本)는 inKanji. 중국어는 늘 붙어 있어 따지지 않는다
 */
function places(sentence: string, expression: string): { at: number; inKanji: boolean }[] {
  const s = straightQuotes(sentence).toLowerCase();
  const e = straightQuotes(expression).toLowerCase();
  const han = (i: number) => KANA.test(s) && HAN.test(s[i] ?? "");
  const out: { at: number; inKanji: boolean }[] = [];
  for (let i = e ? s.indexOf(e) : -1; i >= 0; i = s.indexOf(e, i + 1)) {
    if (sameWord(s[i - 1], e[0]) || sameWord(e[e.length - 1], s[i + e.length])) continue;
    out.push({ at: i, inKanji: (han(i - 1) && han(i)) || (han(i + e.length) && han(i + e.length - 1)) });
  }
  return out;
}

/** 낼 수 없는 빈칸인지: 빈칸이 낱말 가운데에 있거나(gr___), 정답이 문장에 또 나와 보인다 */
export function badBlank(sentence: string, answer: string): boolean {
  const s = sentence.normalize("NFC");
  const a = answer.normalize("NFC").trim();
  const i = s.indexOf("___");
  const cuts = sameWord(s[i - 1], a[0]) || sameWord(a[a.length - 1], s[i + 3]);
  return cuts || places(s.replace("___", "\n"), a).some((p) => !p.inKanji);
}

/** 모음 앞에서 줄여 쓰거나(l’) 꼴이 바뀌는(cet, de l’) 프랑스어 낱말. 하이픈 뒤(prends-le)와 앞말에 붙은 것은 아니다 */
const FR_ELIDES = /(?:^|[^\p{L}\p{N}-])(?:le|la|je|de|ne|me|te|se|que|ce|du|au|ma|ta|sa|jusque|lorsque|puisque) $/u;
const FR_ELIDED = /(?:^|[^\p{L}\p{N}])(?:[ldjmtsnc]|qu)'$/u;
/** 모음으로 시작하지만 줄여 쓰지 않는 낱말 (le onze, le oui) */
const FR_NO_ELISION = /^(?:onz|ouais|oui|ouistiti|uhlan)/u;
/** h로 시작하고 줄여 쓰는 흔한 낱말. h는 낱말마다 달라서(l’hôtel, le héros) 확실한 것만 적는다 */
const FR_MUTE_H =
  /^(?:habi|haleine|harmoni|hebdo|héberg|hélico|herbe|hérit|héroïne|héroïque|hésit|heure|heureu|hier(?!\p{L})|hirondelle|histo|hiver|homm|homo|honnête|honneur|honor|hôpita|horaire|horizon|horloge|horoscope|horreur|horrible|hospital|hostil|hôte|huile|huître|humain|humanit|humble|humeur|humid|humili|humour|hygiène|hyper|hypo)/u;
/** la·una 대신 el·un이 오는 스페인어 낱말 (강세 있는 a로 시작하는 여성 명사). 동사로도 쓰는 ama, habla는 뺀다 */
const ES_STRESSED_A = /^(?:agua|águila|ala|alba|alma|ancla|área|arma|arpa|asma|aula|hacha|hada|hambre)$/u;

/** 모음 글자로 시작하지만 자음 소리라 a가 오는 영어 낱말 (a university, a useful, a one-way) */
const EN_CONSONANT_SOUND = /^(?:eu|on(?:e|ce)(?!\p{L})|uni|u[^aeiou][aeiou])/u;

/** 전치사와 관사가 줄어 붙는지: de el → del, à le → au. 프랑스어는 뒤가 동사원형이면 대명사라서 그대로 쓴다 (envie de le voir) */
const CONTRACTS: Record<string, RegExp> = {
  es: /(?:^|[^\p{L}])(?:de|a) el(?!\p{L})/u,
  fr: /(?:^|[^\p{L}])(?:de|à) les? (?!\p{L}*(?:er|ir|re)(?!\p{L}))/u,
};
/** 전치사로 끝난 정답 뒤에 올 수 없는 말. 목적어가 빠졌거나(j'y tiens beaucoup) 전치사가 겹친다(de del error) */
const DANGLES: Record<string, RegExp> = {
  es: /^(?:de|a|en|con) (?:del|al|hasta|pero|porque|aunque|y)(?!\p{L})|^(?:de|a|en|con)\s*(?:[.,;:!?]|$)/u,
  fr: /^(?:de|à) (?:du|au|aux|mais|car|et|parce|beaucoup(?! d[e'])|pas)(?!\p{L})|^(?:de|à)\s*(?:[.,;:!?]|$)/u,
};

/** 정답이 빈칸 앞뒤의 말과 어울리지 않는지 — "Le ___"+"hôtel"(l’hôtel), "la ___"+"agua"(el agua), "avons besoin de"+"une"(d’une). 확실히 틀린 것만 */
export function clashesAtBlank(lang: string, sentence: string, answer: string): boolean {
  const [left, right] = straightQuotes(sentence.normalize("NFC")).toLowerCase().split("___");
  const typed = straightQuotes(answer.normalize("NFC")).trim().toLowerCase();
  const tail = (typed.match(/[\p{L}']+$/u)?.[0] ?? "") + (right ?? "");
  if (DANGLES[lang]?.test(tail)) return true;
  // 이음매를 걸친 것만 본다. 정답 안의 de le는 따지지 않는다
  if (CONTRACTS[lang]?.test(tail) || CONTRACTS[lang]?.test(`${left.match(/\S*\s*$/)?.[0]}${typed} `)) return true;
  if (
    lang === "fr" && FR_ELIDES.test(` ${tail.split(" ")[0]} `) &&
    elidesBefore((right ?? "").match(/^ (.*)/u)?.[1] ?? "")
  ) {
    return true;
  }
  const before = straightQuotes(sentence.normalize("NFC").split("___")[0]).replace(/\s+$/, " ");
  const b = before.toLowerCase();
  const a = answer.normalize("NFC").trim().toLowerCase();
  if (lang === "fr") {
    if (FR_ELIDED.test(b)) return /^[bcdfgj-np-tv-xz]/u.test(a);
    return elidesBefore(a) && FR_ELIDES.test(b);
  }
  if (lang === "en") {
    if (/(?:^|[^\p{L}])a $/u.test(b)) return /^[aeiou]/.test(a) && !EN_CONSONANT_SOUND.test(a);
    // h는 낱말마다 다르고, MRI처럼 글자로 읽는 말은 an이 맞다
    return /(?:^|[^\p{L}])an $/u.test(b) && /^[bcdfgj-np-tv-z][a-z]/.test(answer.trim());
  }
  if (lang === "es") {
    if (ES_STRESSED_A.test(a)) return /(?:^|[^\p{L}])(?:la|una) $/u.test(b);
    // y → e, o → u. 문장 첫 ¿Y …?는 바뀌지 않는다
    if (/^h?[ií](?![aeo])/u.test(a)) return /[^¿¡.?!\s] y $/u.test(b);
    return /^h?[oó]/u.test(a) && /[^¿¡.?!\s] o $/u.test(b);
  }
  return false;
}

const FR_VOWEL = /^[aeiouàâæéèêëîïôœùû]/u;
/** 앞말이 줄어 붙는 낱말인지 (l'orage, l'hôtel). FR_MUTE_H에 없는 h 낱말은 false */
const elidesBefore = (w: string) => (FR_VOWEL.test(w) && !FR_NO_ELISION.test(w)) || FR_MUTE_H.test(w);

/** 정관사와 낱말 하나로 된 표현을 나눈다: la mesa → la, mesa · l'eau → l', eau. 지명(La Paz)과 여러 낱말은 null */
export function bareNoun(lang: string, text: string): { article: string; word: string } | null {
  const pattern = { es: /^(el|la|los|las) (\p{L}[\p{L}-]*)$/iu, fr: /^(?:(le|la|les) |(l'))(\p{L}[\p{L}-]*)$/iu }[lang];
  const parts = pattern && straightQuotes(text.normalize("NFC").trim()).match(pattern)?.slice(1).filter(Boolean);
  if (!parts || parts[1][0] !== parts[1][0].toLowerCase()) return null;
  return { article: parts[0].toLowerCase(), word: parts[1] };
}

const DEFINITE: Record<string, Record<string, string>> = {
  fr: { un: "le", une: "la", des: "les" },
  es: { un: "el", una: "la", unos: "los", unas: "las" },
};

/**
 * 카드 앞면의 관사는 정관사로 통일한다 (기본 덱과 같게). 모델이 가끔 un을 준다: un orage → l'orage, una mesa → la mesa
 * 줄여 쓰는지 모르는 h 낱말(un hareng)은 le인지 l'인지 알 수 없어 그대로 둔다
 */
export function definiteArticle(lang: string, article: string, word: string): string {
  const to = DEFINITE[lang];
  if (!to) return article;
  const w = word.normalize("NFC").trim().toLowerCase();
  const a = straightQuotes(article);
  if (lang === "fr") {
    if (/^(?:l'|le|la|une?)(?:\/(?:le|la|une?))*$/i.test(a) && elidesBefore(w)) return "l'";
    if (/^h/.test(w)) return a;
  }
  if (lang === "es" && ES_STRESSED_A.test(w)) return "el"; // el agua. 모델은 la나 el/la도 준다
  return a.split("/").map((x) => to[x.toLowerCase()] ?? x).join("/");
}

/**
 * 문장 속 표현을 빈칸으로 바꾼다 (저장 문맥 빈칸 cloze_saved).
 * 대소문자·NFC·아포스트로피 모양 차이는 무시하고 한 자리만. 낱말로 나온 자리가 없거나 정답이 또 보이면 null
 */
export function blankOut(sentence: string, expression: string): { text: string; answer: string } | null {
  const s = sentence.normalize("NFC");
  const e = expression.normalize("NFC").trim();
  const found = places(s, e);
  const idx = (found.find((p) => !p.inKanji) ?? found[0])?.at;
  if (idx === undefined) return null;
  const blank = { text: s.slice(0, idx) + "___" + s.slice(idx + e.length), answer: s.slice(idx, idx + e.length) };
  return badBlank(blank.text, blank.answer) ? null : blank;
}

/**
 * 빈칸 정답 후보: 문장 속 형태 + (그 형태가 표현과 같을 때만) 읽기 — ja는 가나로 써도 정답 (zh 병음은 채점에서 오답, grade.ts).
 * 활용형(食べた)은 읽기(たべる)와 맞지 않으니 넣지 않음
 */
export function acceptedWithReading(answer: string, forms: string[], reading: string | null | undefined): string[] {
  const out = [answer];
  if (reading && forms.some((f) => normalizeExpression(f) === normalizeExpression(answer))) out.push(reading);
  return out;
}
