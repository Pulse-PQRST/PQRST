// 공유 시트 1-3 문장 고르기 — 확장 JS 엔진의 Intl.Segmenter·\p{} 지원이 불확실해서 직접 나눈다
//   나누는 곳: 줄바꿈 · 문장 부호(. ! ? …) 뒤 공백 · 。！？ 뒤(공백 없어도)
//   안 나누는 곳: 따옴표·괄호 안, 약자(Mr. Dr. Sra. Mme.), 이니셜(J. K.), 점 약어(U.S. e.g. p.m.), 목록 번호(1.),
//     다음 글자가 소문자일 때(approx. five). 그래도 틀리면 이어서 고르면 된다. 덜 끊는 쪽으로 틀리게 둔다
//   메모리 때문에 앞 300문장만
import { cutsKanji } from './cloze.ts';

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
const ABBREVIATIONS = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'jr', 'sr', 'st', 'vs', 'approx', 'sra', 'srta', 'dra', 'ud', 'uds', 'lic', 'ing', 'pág', 'mme', 'mmes', 'mlle', 'mlles', 'av', 'apr']);
// 숫자 앞에서만 약자 (No. 5 · p. 12 · vol. 3) — "No. I refuse."는 끊는다
const NUMBER_ABBREVIATIONS = new Set(['no', 'nº', 'p', 'pp', 'vol']);

const isSpace = (ch: string | undefined) => ch !== undefined && /\s/.test(ch);
const isLower = (ch: string | undefined) => ch !== undefined && ch !== ch.toUpperCase() && ch === ch.toLowerCase();
const isUpper = (ch: string) => ch !== ch.toLowerCase() && ch === ch.toUpperCase();
const isDigit = (ch: string | undefined) => ch !== undefined && ch >= '0' && ch <= '9';
// 대소문자가 있는 글자(라틴 등)와 숫자 — 마침표 앞 낱말을 잘라낼 때
const isWordChar = (ch: string) => isDigit(ch) || ch.toUpperCase() !== ch.toLowerCase() || ch === 'º';

/** 마침표 하나로 끝난 buf 뒤에서 문장이 이어지는지 (약자·이니셜·목록 번호) */
function abbreviationContinues(buf: string, after: string): boolean {
  const chars = [...buf.slice(0, -1)];
  let k = chars.length;
  while (k > 0 && (isWordChar(chars[k - 1]) || (chars[k - 1] === '.' && k > 1 && isWordChar(chars[k - 2])))) k--;
  const word = chars.slice(k).join('');
  if (!word) return false;
  const letters = [...word];
  // 이니셜 J. K. — 대명사 I는 빼고 ("So did I. Then")
  if (letters.length === 1 && isUpper(word) && word !== 'I') return true;
  // U.S. · e.g. · p.m. — 글자 하나와 점이 번갈아
  if (/^[^.](\.[^.])+$/.test(word) && letters.every((ch) => ch === '.' || !isDigit(ch))) return true;
  const lower = word.toLowerCase();
  // 프랑스어 MM. (Messieurs) — 소문자 mm은 밀리미터
  if (ABBREVIATIONS.has(lower) || word === 'MM') return true;
  if (NUMBER_ABBREVIATIONS.has(lower) && isDigit(after)) return true;
  // 목록 번호 "1." — 문장 맨 앞에 숫자만 있으면 뒤 문장에 붙인다
  if (letters.every(isDigit) && buf.trim() === `${word}.`) return true;
  return false;
}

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
      if (run === '.' && !closed && abbreviationContinues(buf, after)) continue;
    }
    push();
  }
  push();
  return { parts, unclosed: depth() > 0 };
}

export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\r?\n+/)) {
    const max = MAX_SENTENCES - out.length;
    let r = splitLine(line, true, max);
    // 여는 따옴표만 있고 안 닫히면 그 뒤를 통째로 한 문장으로 만들게 되니, 따옴표를 무시하고 다시
    if (r.unclosed) r = splitLine(line, false, max);
    out.push(...r.parts);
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

/** 고른 문장들을 원래 순서로 잇기 — 。！？로 끝나면 띄어쓰기 없이 */
export function joinSentences(list: string[]): string {
  return list.reduce((acc, s, i) => (i === 0 ? s : /[。！？]$/.test(acc) ? acc + s : `${acc} ${s}`), '');
}

/** 1-3을 보여줄지: 2문장 이상이거나 300자 초과 */
export function needsSelection(text: string, maxChars: number): boolean {
  return [...text].length > maxChars || splitSentences(text).length >= 2;
}

/** 직접 입력한 표현이 나온 문장 하나. AI가 고른 문장(번역이 있다)을 먼저 보고, 없으면 원문에서. 낱말로 나온 문장이 먼저다 */
export function sentenceWith(expression: string, contexts: (string | null)[], raw: string | null): string | null {
  const x = expression.trim();
  const list = [...contexts.filter((s) => s !== null), ...splitSentences(raw ?? '')].filter((s) => findExpression(s, x) >= 0);
  const alone = (s: string) => {
    const i = findExpression(s, x);
    const edge = (at: number) => isWordChar(s[at] ?? '');
    return !(edge(i - 1) && edge(i)) && !(edge(i + x.length) && edge(i + x.length - 1));
  };
  return list.find(alone) ?? list[0] ?? null;
}

/**
 * 문장에서 표현이 나오는 첫 자리. 낱말로 나온 자리를 먼저 찾고(l'eau의 eau), 없으면 다른 낱말 안이라도(cats의 cat). 없으면 -1
 *   일본어 한자는 다른 한자에 붙지 않은 자리를 먼저 찾는다 (日本でこの本を의 本). 서버 _shared/text.ts의 빈칸 만들기는 다른 낱말 안을 세지 않는다
 */
export function findExpression(sentence: string, expression: string): number {
  const fold = (x: string) => x.replace(/’/g, "'").toLowerCase();
  const s = fold(sentence);
  const e = fold(expression);
  if (!e) return -1;
  const edge = (ch: string | undefined) => ch !== undefined && isWordChar(ch);
  const first = s.indexOf(e);
  for (let i = first; i >= 0; i = s.indexOf(e, i + 1)) {
    if (cutsKanji(s, i, i + e.length)) continue;
    if (!(edge(s[i - 1]) && edge(e[0])) && !(edge(s[i + e.length]) && edge(e[e.length - 1]))) return i;
  }
  return first;
}
