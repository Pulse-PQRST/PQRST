// 퀴즈 문장 그리기 — 빈칸 길이를 정답에 맞추고, 요미가나를 붙일 조각으로 나눈다
const BLANK = '___';
const KANA = /[\u3041-\u3096\u30a1-\u30fa]/;
const HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff々〆]/;
// 전각으로 그려지는 글자 (한자·가나·전각 기호)
const WIDE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff01-\uff60]/;

export const hasKanji = (s: string) => HAN.test(s);

/** 일본어 문장의 [start, end)가 앞뒤 한자와 붙어 다른 낱말의 일부로 보이는지 (日本의 本). 중국어는 늘 붙어 있어 따지지 않는다 */
export function cutsKanji(sentence: string, start: number, end: number): boolean {
  if (!KANA.test(sentence)) return false;
  const han = (i: number) => HAN.test(sentence[i] ?? '');
  return (han(start - 1) && han(start)) || (han(end) && han(end - 1));
}

/** 정답과 글자 수가 같은 밑줄. 띄어쓰기는 그대로 두어 몇 낱말인지 보인다 */
export function blankFor(answer: string | null | undefined): string {
  const a = answer?.normalize('NFC').trim();
  if (!a) return BLANK;
  return [...a].map((ch) => (/\s/.test(ch) ? ' ' : WIDE.test(ch) ? '＿' : '_')).join('');
}

/** 빈칸 길이를 정답에 맞춘 문장 */
export function sizedSentence(sentence: string, answer: string | null | undefined): string {
  return sentence.replace(BLANK, () => blankFor(answer));
}

/** 서버 _shared/furigana.ts와 같은 모양. 이어 붙이면 원래 문장 */
export interface FuriganaPart {
  text: string;
  reading?: string;
}

type Range = [start: number, end: number];

/** 문장에서 needle이 나오는 모든 자리. 다른 한자에 붙지 않은 자리가 있으면 그것만 */
function occurrences(sentence: string, needle: string): Range[] {
  const out: Range[] = [];
  if (!needle) return out;
  for (let i = sentence.indexOf(needle); i >= 0; i = sentence.indexOf(needle, i + needle.length)) out.push([i, i + needle.length]);
  const free = out.filter(([a, b]) => !cutsKanji(sentence, a, b));
  return free.length ? free : out;
}

/**
 * 플래시카드 앞면에서 읽기를 가릴 자리 = 문제 단어.
 * 활용형이라 그대로 없으면(食べる → 食べた) 마지막 한자까지의 줄기(食)로 찾는다.
 * あまり…ない처럼 떨어진 문형은 조각을 차례로. 한 조각이라도 없으면 찾지 못한 것이다
 */
export function targetRanges(sentence: string, expression: string): Range[] {
  const pieces = expression.split(/…|\.{3}/).map((x) => x.trim()).filter(Boolean);
  if (pieces.length > 1) {
    const out: Range[] = [];
    let from = 0;
    for (const piece of pieces) {
      const hit = occurrences(sentence, piece).find(([a]) => a >= from);
      if (!hit) return [];
      out.push(hit);
      from = hit[1];
    }
    return out;
  }
  const exact = occurrences(sentence, expression);
  if (exact.length) return exact;
  const chars = [...expression];
  while (chars.length && !hasKanji(chars[chars.length - 1])) chars.pop();
  return occurrences(sentence, chars.join(''));
}

/** 문제 단어 말고도 한자가 있는지 */
export function hasOtherKanji(sentence: string, expression: string): boolean {
  let rest = '';
  let at = 0;
  for (const [a, b] of targetRanges(sentence, expression)) {
    rest += sentence.slice(at, a);
    at = b;
  }
  return hasKanji(rest + sentence.slice(at));
}

export interface RubyUnit {
  text: string;
  reading?: string;
  /** 형광 (플래시카드의 문제 단어) */
  mark: boolean;
  tail: string;
  tailMark: boolean;
}

const overlaps = (ranges: Range[] | undefined, a: number, b: number) => !!ranges?.some(([x, y]) => a < y && b > x);

/**
 * 줄바꿈 단위로 나눈다: 읽기가 붙은 한자 · 빈칸 · 라틴 낱말은 통째로, 나머지는 한 글자씩.
 * 닫는 문장부호는 줄 맨 앞에 오지 않게 앞 조각(tail)에 붙인다
 *   answer: 빈칸 정답(길이 맞추기) · mark: 강조할 자리 · hide: 읽기를 가릴 자리
 */
export function rubyUnits(
  parts: FuriganaPart[],
  { answer, mark, hide }: { answer?: string | null; mark?: Range[]; hide?: Range[] } = {},
): RubyUnit[] {
  const out: RubyUnit[] = [];
  let at = 0;
  const push = (text: string, shown: string, reading?: string) => {
    const end = at + text.length;
    const marked = overlaps(mark, at, end);
    const last = out.at(-1);
    if (!reading && last && TAIL.test(text) && (!last.tail || last.tailMark === marked)) {
      last.tail += text;
      last.tailMark = marked;
    } else {
      const r = reading && !overlaps(hide, at, end) ? { reading } : {};
      out.push({ text: shown, ...r, mark: marked, tail: '', tailMark: false });
    }
    at = end;
  };
  for (const p of parts) {
    if (p.reading) push(p.text, p.text, p.reading);
    else for (const x of p.text.match(/___|[A-Za-z0-9]+|[\s\S]/gu) ?? []) push(x, x === BLANK ? blankFor(answer) : x);
  }
  return out;
}
const TAIL = /^[、。，．！？!?,.」』）)】〉》”’…ーっゃゅょッャュョ]$/;
