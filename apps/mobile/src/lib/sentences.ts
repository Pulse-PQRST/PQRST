// 공유 시트 1-3 문장 고르기 — 확장 JS 엔진의 Intl.Segmenter·\p{} 지원이 불확실해서 직접 나눈다
//   나누는 곳: 줄바꿈 · 문장 부호(. ! ? …) 뒤 공백 · 。！？ 뒤(공백 없어도)
//   안 나누는 곳: 따옴표·괄호 안, 약자(Mr. Dr. Sra. Mme.), 이니셜(J. K.), 점 약어(U.S. e.g. p.m.), 목록 번호(1.),
//     다음 글자가 소문자일 때(approx. five). 문장 부호 뒤 이모지는 앞 문장에 넣는다 ("So good! 😂"가 두 문장이 되지 않게)
//     그래도 틀리면 이어서 고르면 된다. 덜 끊는 쪽으로 틀리게 둔다
//   메모리 때문에 앞 300문장만
export const MAX_SENTENCES = 300;

const CJK_END = '。！？';
const LATIN_END = '.!?…';
// 여는 것 → 닫는 것. 이 안에서는 끊지 않는다 (ASCII "는 열고 닫는 글자가 같아서 따로 센다)
const PAIRS: Record<string, string> = {
  '「': '」',
  '『': '』',
  '（': '）',
  '【': '】',
  '《': '》',
  '〈': '〉',
  '“': '”',
  '«': '»',
  '(': ')',
  '[': ']',
};
// 문장 부호 바로 뒤에 붙으면 앞 문장에 넣는 것 (' ’는 아포스트로피와 같아서 안쪽 판단엔 안 씀)
const CLOSERS = new Set([...Object.values(PAIRS), "'", '’']);
const OPENERS = new Set([...Object.keys(PAIRS), '"']);
// 뒤에 점이 와도 문장이 안 끝나는 약자 (영어·스페인어·프랑스어, 소문자로 비교). 프랑스어 M.은 이니셜 규칙으로 걸린다
const ABBREVIATIONS = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'jr', 'sr', 'st', 'vs', 'approx', 'sra', 'srta', 'dra', 'ud', 'uds', 'lic', 'ing', 'pág', 'mme', 'mmes', 'mlle', 'mlles', 'av', 'apr', 'al', 'inc', 'ltd', 'corp', 'ee', 'uu']);
// 첫 글자가 대문자일 때만 약자 (Mt. Fuji · Gov. Newsom). 소문자는 다른 낱말일 수 있다
const TITLES = new Set(['Mt', 'Ft', 'Gov', 'Gen', 'Sen', 'Rep', 'Col', 'Capt', 'Lt', 'Sgt', 'Rev', 'Hon']);
// 숫자 앞에서만 약자 (No. 5 · p. 12 · Fig. 3 · Jan. 5) — "No. I refuse."는 끊는다
const NUMBER_ABBREVIATIONS = new Set([
  'no', 'nº', 'núm', 'p', 'pp', 'vol', 'fig', 'chap', 'ch', 'art', 'sec', 'ed',
  'jan', 'feb', 'mar', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
]);

// 점 약어지만 문장 끝에도 자주 오는 것. 뒤 낱말이 새 문장을 여는 말이면 끊는다 ("at 5 p.m. He was tired." · "p.m. Tuesday"는 그대로)
const ENDING_ABBREVIATIONS = new Set(['a.m', 'p.m', 'u.s', 'u.k', 'd.c']);
const STARTERS = new Set(['The', 'He', 'She', 'It', 'They', 'We', 'You', 'I', "I'm", 'But', 'And', 'So', 'This', 'That', 'There', 'My', 'His', 'Her', 'Our', 'Then']);

/** 이모지 (국기·피부색·이어 붙인 것까지). 확장 엔진의 \p{}를 못 믿어서 범위로 본다 */
const isEmoji = (ch: string | undefined) => {
  const c = ch?.codePointAt(0) ?? 0;
  return (c >= 0x1f000 && c <= 0x1faff) || (c >= 0x2600 && c <= 0x27bf) || (c >= 0x2b00 && c <= 0x2bff);
};
/** 이모지 뒤에 붙는 것: 변형 선택자, 이음 글자, 깃발 태그 */
const isEmojiJoin = (ch: string | undefined) => ch === '\ufe0f' || ch === '\u200d' || (ch?.codePointAt(0) ?? 0) >= 0xe0020;

const isSpace = (ch: string | undefined) => ch !== undefined && /\s/.test(ch);
/** 끝에 붙은 이모지와 공백을 뗀 글 */
const dropLastEmoji = (x: string) => {
  const chars = [...x];
  while (chars.length && (isEmoji(chars.at(-1)) || isEmojiJoin(chars.at(-1)) || isSpace(chars.at(-1)))) chars.pop();
  return chars.join('');
};
const onlyEmoji = (x: string) => !dropLastEmoji(x);
const isLower = (ch: string | undefined) => ch !== undefined && ch !== ch.toUpperCase() && ch === ch.toLowerCase();
const isUpper = (ch: string) => ch !== ch.toLowerCase() && ch === ch.toUpperCase();
const isDigit = (ch: string | undefined) => ch !== undefined && ch >= '0' && ch <= '9';
// 대소문자가 있는 글자(라틴 등)와 숫자 — 마침표 앞 낱말을 잘라낼 때
export const isWordChar = (ch: string) => isDigit(ch) || ch.toUpperCase() !== ch.toLowerCase() || ch === 'º';

/** 마침표 하나로 끝난 buf 뒤에서 문장이 이어지는지 (약자·이니셜·목록 번호) */
function abbreviationContinues(buf: string, next: string): boolean {
  const after = next[0];
  const chars = [...buf.slice(0, -1)];
  let k = chars.length;
  while (k > 0 && (isWordChar(chars[k - 1]) || (chars[k - 1] === '.' && k > 1 && isWordChar(chars[k - 2])))) k--;
  const word = chars.slice(k).join('');
  if (!word) return false;
  const letters = [...word];
  // 이니셜 J. K. — 대명사 I는 빼고 ("So did I. Then")
  if (letters.length === 1 && isUpper(word) && word !== 'I') return true;
  // U.S. · e.g. · p.m. — 글자 하나와 점이 번갈아
  if (/^[^.](\.[^.])+$/.test(word) && letters.every((ch) => ch === '.' || !isDigit(ch))) {
    return !(ENDING_ABBREVIATIONS.has(word.toLowerCase()) && STARTERS.has(next.replace(/’/g, "'").replace(/[,.!?…]+$/, '')));
  }
  const lower = word.toLowerCase();
  // 프랑스어 MM. (Messieurs) — 소문자 mm은 밀리미터
  if (ABBREVIATIONS.has(lower) || TITLES.has(word) || word === 'MM') return true;
  // 스페인어 a. C. · d. C. (기원전·후)
  if ((word === 'a' || word === 'd') && after === 'C') return true;
  if (NUMBER_ABBREVIATIONS.has(lower) && isDigit(after)) return true;
  // 목록 번호 "1." — 문장 맨 앞에 숫자만 있으면 뒤 문장에 붙인다
  if (letters.every(isDigit) && buf.trim() === `${word}.`) return true;
  return false;
}

/** k부터 다음 공백 앞까지 */
const wordAt = (chars: string[], k: number) => {
  let end = k;
  while (end < chars.length && !isSpace(chars[end])) end++;
  return chars.slice(k, end).join('');
};

/** 한 줄 나누기. quotes=false면 따옴표·괄호 안을 따지지 않는다 (짝이 안 맞는 줄을 다시 나눌 때) */
function splitLine(line: string, quotes: boolean, max: number): { parts: string[]; unclosed: boolean } {
  const chars = [...line];
  const parts: string[] = [];
  const stack: string[] = [];
  let quoted = false; // ASCII " 안
  let buf = '';
  const push = () => {
    if (buf.trim()) parts.push(buf.trim());
    buf = '';
  };
  const depth = () => stack.length + (quoted ? 1 : 0);
  const track = (ch: string) => {
    if (!quotes) return;
    if (ch === '"') quoted = !quoted;
    else if (PAIRS[ch]) stack.push(PAIRS[ch]);
    else if (stack[stack.length - 1] === ch) stack.pop();
  };
  const isCloser = (ch: string | undefined) =>
    ch !== undefined && (ch === '"' ? !quotes || quoted : CLOSERS.has(ch));

  for (let i = 0; i < chars.length && parts.length < max; i++) {
    const ch = chars[i];
    buf += ch;
    const cjk = CJK_END.includes(ch);
    if (!cjk && !LATIN_END.includes(ch)) {
      track(ch);
      continue;
    }
    // 같은 종류 부호가 이어지면(！！ · ?! · ...) 같이 넣고, 바로 뒤 닫는 따옴표·괄호도 앞 문장에 넣는다
    const ends = cjk ? CJK_END : LATIN_END;
    let run = ch;
    while (i + 1 < chars.length && ends.includes(chars[i + 1])) {
      run += chars[++i];
      buf += chars[i];
    }
    let closed = false;
    while (isCloser(chars[i + 1])) {
      buf += chars[++i];
      track(chars[i]);
      closed = true;
    }
    if (depth() > 0) continue; // 따옴표·괄호 안
    // 문장 부호 뒤 이모지는 앞 문장에. 이모지까지 있으면 확실히 끝난 문장이다
    let e = i + 1;
    while (isSpace(chars[e])) e++;
    if (isEmoji(chars[e])) {
      let end = e;
      for (let j = e; isEmoji(chars[j]) || isEmojiJoin(chars[j]) || isSpace(chars[j]); j++) if (!isSpace(chars[j])) end = j;
      buf += chars.slice(i + 1, end + 1).join('');
      i = end;
      push();
      continue;
    }
    const next = chars[i + 1];
    if (cjk) {
      // 「…。」と言った처럼 닫는 괄호 뒤에 바로 글이 이어지면 같은 문장
      if (!closed || next === undefined || isSpace(next) || OPENERS.has(next)) push();
      continue;
    }
    // 뒤가 공백이거나 줄 끝일 때만 (3.5 · e.g 안쪽 마침표는 안 끊음)
    if (next !== undefined && !isSpace(next)) continue;
    let k = i + 1;
    while (isSpace(chars[k])) k++;
    const after = chars[k];
    if (after !== undefined) {
      if (isLower(after)) continue; // 영어·스페인어·프랑스어 문장은 소문자로 시작하지 않음 (approx. five · Well… ok)
      if (run === '.' && !closed && abbreviationContinues(buf, wordAt(chars, k))) continue;
    }
    push();
  }
  push();
  return { parts, unclosed: depth() > 0 };
}

/** 한 문장으로 보내기에 긴 길이 (공유는 300자까지) */
const LONG = 300;

/** 줄 전체를 감싼 따옴표를 뗀 글. 감싼 것이 아니면 null ("A." said "B."처럼 앞뒤가 따로인 것도) */
function unwrap(line: string): string | null {
  const chars = [...line.trim()];
  const last = chars.length - 1;
  if (last < 2) return null;
  const inner = chars.slice(1, -1);
  if (chars[0] === '"') return chars[last] === '"' && !inner.includes('"') ? inner.join('') : null;
  const close = ({ '“': '”', '«': '»', '「': '」', '『': '』' } as Record<string, string>)[chars[0]];
  if (!close || chars[last] !== close) return null;
  let depth = 0;
  for (const ch of inner) {
    if (ch === chars[0]) depth++;
    else if (ch === close && --depth < 0) return null;
  }
  return inner.join('');
}

export function splitSentences(text: string): string[] {
  const out: string[] = [];
  const lines = text.split(/\r?\n+/);
  const only = lines.filter((l) => l.trim()).length === 1;
  for (const line of lines) {
    const max = MAX_SENTENCES - out.length;
    let r = splitLine(line, true, max);
    // 여는 따옴표만 있고 안 닫히면 그 뒤를 통째로 한 문장으로 만들게 되니, 따옴표를 무시하고 다시
    if (r.unclosed) r = splitLine(line, false, max);
    // 글 전체를 따옴표로 감싸 보내는 앱이 있다 (Android Chrome). 안쪽을 나눈다. 긴 글 속 짧은 대사는 그대로 둔다
    const inner = r.parts.length === 1 && (only || [...line].length > LONG) ? unwrap(line) : null;
    if (inner) {
      const x = splitLine(inner, true, max);
      if (!x.unclosed && x.parts.length > 1) r = x;
    }
    // 이모지만 있는 줄도 앞 문장에
    if (r.parts.length === 1 && out.length && onlyEmoji(r.parts[0])) out[out.length - 1] += ` ${r.parts[0]}`;
    else out.push(...r.parts);
    if (out.length >= MAX_SENTENCES) return out.slice(0, MAX_SENTENCES);
  }
  return out;
}

const URL_LINE = /^\s*https?:\/\/\S+\s*$/i;
const TRAILING_URL = /\s+https?:\/\/\S+\s*$/i;

/**
 * Android 공유 글에 붙어 오는 출처 링크 떼기 (Chrome 등은 고른 문장 뒤 줄에 페이지 URL을 붙임)
 *   링크만 있는 줄과 글 맨 끝에 붙은 링크만 뗀다. 문장 중간 링크는 둔다. 링크뿐이면 빈 문자열
 */
export function stripSharedUrls(text: string): string {
  let t = text
    .split(/\r?\n/)
    .filter((line) => !URL_LINE.test(line))
    .join('\n')
    .trim();
  while (TRAILING_URL.test(t)) t = t.replace(TRAILING_URL, '').trim();
  return t;
}

// 띄어 쓰지 않는 글자: 한자·가나·전각 문장 부호 (한글은 아님)
const NO_SPACE = /[\u3001-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff01-\uff9f]/;

// 중국어와 영어가 같이 쓰는 따옴표·말줄임표. 어느 쪽 글인지는 안쪽 글자로 본다
const SHARED = '[“”‘’"…—]';
const TAIL = new RegExp(`${SHARED}+$`);
const HEAD = new RegExp(`^${SHARED}+`);

/** 고른 문장들을 원래 순서로 잇기 — 일본어·중국어끼리 이어지면(줄이 끊긴 PDF·자막도) 띄어쓰기 없이 */
export function joinSentences(list: string[]): string {
  const tight = (a: string, b: string) => {
    const end = dropLastEmoji(a).replace(TAIL, '');
    return /[。！？]$/.test(end) || (NO_SPACE.test(end.slice(-1)) && NO_SPACE.test(b.replace(HEAD, '').charAt(0)));
  };
  return list.reduce((acc, s, i) => (i === 0 ? s : tight(acc, s) ? acc + s : `${acc} ${s}`), '');
}

/** 1-3을 보여줄지: 2문장 이상이거나 300자 초과 */
export function needsSelection(text: string, maxChars: number): boolean {
  return [...text].length > maxChars || splitSentences(text).length >= 2;
}
