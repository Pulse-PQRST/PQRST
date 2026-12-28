// 문장에서 표현이 나온 자리 찾기 (형광 표시, 직접 입력한 표현의 예문)
import { cutsKanji } from './cloze.ts';
import { isWordChar, splitSentences } from './sentences.ts';

/** 대소문자와 아포스트로피 모양, 줄바꿈을 무시하고 찾을 때 (글자 수는 그대로). iPhone 키보드는 둥근 ’를 넣고, 저장할 때는 곧은 '로 맞춘다 */
export const fold = (x: string) => x.replace(/[’‘]/g, "'").replace(/\s/g, ' ').toLowerCase();

/**
 * 줄이 바뀔 때 떨어지면 안 되는 것을 붙인다. 화면에 그릴 때만 쓴다 (components/Text)
 *   가운뎃점은 앞말에 (다음 줄 맨 앞에 점만 떨어지지 않게), 숫자·영문·닫는 따옴표와 괄호는 뒤의 한글에
 *   (iOS가 '1/분', 'AI/가', '“로그인”/으로'로 끊는다)
 */
export const keepTogether = (x: string) => x.replaceAll(' · ', '\u00a0· ').replace(/([A-Za-z0-9”’)])(?=[가-힣])/g, '$1\u2060');

/**
 * 문구에서 문장 중간에 넣은 줄바꿈(\u2028). 보통 글씨에서는 줄을 바꾸고, 큰 글씨에서는 띄어쓰기로 바꾼다
 *   (줄이 이미 바뀐 뒤에 또 바뀌어 '맞춰' 같은 한 낱말만 한 줄에 남는다). 문장이 끝난 자리는 \n이라 그대로 둔다
 */
export const softBreaks = (x: string, large: boolean) => x.replaceAll('\u2028', large ? ' ' : '\n');

/** 문장 번역 잇기. 마침표 없이 끝난 문장(SNS 글) 뒤는 줄을 바꾼다. 띄어쓰기만 하면 어디서 끊기는지 안 보인다 */
export const joinTranslations = (list: string[]) =>
  list.reduce((acc, x, i) => (i === 0 ? x : acc + (/[가-힣A-Za-z0-9]$/.test(acc) ? '\n' : ' ') + x), '');

/** 빈 것을 빼고 가운뎃점으로 잇는다 */
export const dots = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');

/**
 * 저장 목록에서 찾을 때 쓰는 꼴. 채점(서버 looseKey)처럼 악센트(병음 성조 포함)와 아포스트로피, 하이픈, 문장부호를 무시하고
 * 가타카나와 히라가나, œ와 oe, 전각과 반각을 같게 본다. 일본어 탁점과 한글은 그대로
 */
const searchKey = (x: string) =>
  fold(x.normalize('NFKC'))
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .normalize('NFD')
    .replace(/[\u0300-\u036f']/g, '')
    .normalize('NFC')
    .replace(/[\s\-‐‑–—.,:;=/!?¡¿…~〜"“”«»()。、・·「」『』]+/g, ' ')
    .trim();

/**
 * 검색어가 얼마나 잘 맞는지: 0 똑같다, 1 그 말로 시작한다, 2 안에 들어 있다, null 없다
 *   붙여 쓴 검색어는 맨 앞부터 맞을 때만 (e-mail의 email, nǐ hǎo의 nihao)
 */
export function searchRank(text: string | null | undefined, query: string): 0 | 1 | 2 | null {
  const s = searchKey(text ?? '');
  const q = searchKey(query);
  if (!q) return null;
  const joined = s.replaceAll(' ', '');
  const joinedQ = q.replaceAll(' ', '');
  if (joined === joinedQ) return 0;
  if (joined.startsWith(joinedQ)) return 1;
  return s.includes(q) ? 2 : null;
}

const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ']; // i18n-ignore 자판
const JUNG = 'ㅏ ㅐ ㅑ ㅒ ㅓ ㅔ ㅕ ㅖ ㅗ ㅗㅏ ㅗㅐ ㅗㅣ ㅛ ㅜ ㅜㅓ ㅜㅔ ㅜㅣ ㅠ ㅡ ㅡㅣ ㅣ'.split(' '); // i18n-ignore 자판
const JONG = 'ㄱ ㄲ ㄱㅅ ㄴ ㄴㅈ ㄴㅎ ㄷ ㄹ ㄹㄱ ㄹㅁ ㄹㅂ ㄹㅅ ㄹㅌ ㄹㅍ ㄹㅎ ㅁ ㅂ ㅂㅅ ㅅ ㅆ ㅇ ㅈ ㅊ ㅋ ㅌ ㅍ ㅎ'.split(' '); // i18n-ignore 자판

/** 한글을 누른 자판 순서로 (닭 → ㄷㅏㄹㄱ, 워 → ㅇㅜㅓ) */
const hangulKeys = (key: string) =>
  key
    .replace(/[가-힣]/g, (c) => c.normalize('NFD'))
    .replace(/[\u1100-\u1112]/g, (c) => CHO[c.charCodeAt(0) - 0x1100])
    .replace(/[\u1161-\u1175]/g, (c) => JUNG[c.charCodeAt(0) - 0x1161])
    .replace(/[\u11a8-\u11c2]/g, (c) => JONG[c.charCodeAt(0) - 0x11a8]);

/** 일본어를 로마자로 칠 때 첫 자음이 될 수 있는 가나 (t → た행) */
const ROMAJI: Record<string, string> = {
  k: 'かきくけこ', s: 'さしすせそ', t: 'たちつてと', n: 'なにぬねの', h: 'はひふへほ', m: 'まみむめも', y: 'やゆよ', r: 'らりるれろ', w: 'わを',
  g: 'がぎぐげご', z: 'ざじずぜぞ', d: 'だぢづでど', b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ', c: 'ち', f: 'ふ', j: 'じ',
};

/**
 * 아직 치는 중인 검색어로 보면 맞는지 (searchRank와 같은 값, 0은 없다). 먹다를 치면 머 → 먹 → 먹ㄷ을, 가구를 치면 각을 지난다
 *   일본어를 로마자로 칠 때 끝에 남은 글자(たb)는 뺀다. 첫 자음만 쳤으면(t, sh) 그 행으로 시작하는 말을 찾는다
 *   병음 키보드에서는 ü를 v로 친다 (lǚyóu → lvyou)
 */
export function typingRank(text: string | null | undefined, query: string): 1 | 2 | null {
  const s = hangulKeys(searchKey(text ?? ''));
  const q = hangulKeys(searchKey(query).replace(/([ぁ-ゖー々一-鿿])[a-z]{1,2}$/, '$1').replace(/([ln])v/g, '$1u'));
  if (!q) return null;
  if (/^[a-z][hsy]?$/.test(q) && s && ROMAJI[q[0]]?.includes(s[0])) return 1;
  if (s.replaceAll(' ', '').startsWith(q.replaceAll(' ', ''))) return 1;
  return s.includes(q) ? 2 : null;
}

/** 부호와 악센트, 대소문자를 빼면 같은 글인지 */
export const sameText = (a: string, b: string): boolean => searchKey(a) === searchKey(b);

/** 플래시카드 예문: 저장 문맥이 있으면 그것, 없으면 저장 뒤 만든 AI 예문. 문맥이 표현 그 자체면 앞면에 같은 문장이 두 번 나와서 쓰지 않는다 */
export function flashcardSentence(item: { expression: string; context: string | null; prompt: { example?: string } }): string | null {
  const context = item.context && !sameText(item.context, item.expression) ? item.context : null;
  return context ?? item.prompt.example ?? null;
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

/** 문맥으로 만든 빈칸 문제 (contexts → quiz_items) */
export interface ContextCloze {
  model_answer: string | null;
  blank: string | null;
}

/** 이 문장에 실제로 나온 꼴 (dormir → duermo). 빈칸 문제의 정답이 곧 그 꼴이다. 모르면 null. 퀴즈에서는 서버가 넘겨준다 (sentence_form) */
export function formIn(sentence: string | null, clozes: ContextCloze[] | null | undefined): string | null {
  const hit = sentence && clozes?.find((q) => q.model_answer && q.blank?.replace('___', () => q.model_answer!) === sentence);
  return hit ? hit.model_answer : null;
}

/** 문맥 줄에서 형광을 칠할 말을 찾는 데 쓰는 것 (contexts → quiz_items, captures → candidates) */
export interface ContextForm {
  sentence: string | null;
  quiz_items: ContextCloze[];
  captures: { candidates: { expression: string; base_form: string | null }[] } | null;
}

/** 문맥 문장에서 형광을 칠할 말. 다시 저장한 문장과 잘린 문장은 빈칸 문제가 없어서, 그 글에서 추출한 꼴로 찾는다 (서버의 sentence_form과 같다).
 *  word는 사전형(없으면 저장한 꼴), saved는 처음 저장한 꼴 — 글에서 못 찾으면 이걸로 한 번 더 본다 */
export function shownForm(x: ContextForm, word: string, saved = word): string {
  const form = formIn(x.sentence, x.quiz_items);
  if (form) return form;
  const same = (w: string) => w.toLowerCase() === word.toLowerCase();
  const inSentence = (w: string) => findExpression(x.sentence ?? '', w) >= 0;
  const found = x.captures?.candidates.find((k) => same(k.base_form ?? k.expression) && inSentence(k.expression));
  return found?.expression ?? (inSentence(saved) ? saved : word);
}

/** 읽는 법의 가타카나를 표현에 쓴 대로 되돌린다 (シャワーを浴びる: しゃわーをあびる → シャワーをあびる) */
export function keepKatakana(reading: string, word: string): string {
  let at = 0;
  for (const run of word.match(/[\u30a1-\u30fa][\u30a1-\u30faー]+/g) ?? []) {
    const hira = run.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
    const i = reading.indexOf(hira, at);
    if (i < 0) continue;
    at = i + run.length;
    reading = reading.slice(0, i) + run + reading.slice(at);
  }
  return reading;
}

/** 읽는 법. 표현과 똑같으면(うるさい) 두 번 보여 줄 필요가 없어 null */
export function shownReading(reading: string | null | undefined, ...shown: (string | null | undefined)[]): string | null {
  if (!reading) return null;
  const out = shown.reduce<string>((r, word) => (word ? keepKatakana(r, word) : r), reading);
  return shown.includes(out) ? null : out;
}

const KANA_TAIL = /^[\u3041-\u3096\u30a1-\u30fcー]*$/;

/** 정답의 읽는 법. 활용한 정답은 사전형과 한자 줄기가 같을 때만 만든다 (片付ける かたづける → 片付けて かたづけて). 모르면 null */
function readingOf(answer: string, expression: string, reading: string): string | null {
  if (answer === expression) return reading;
  // 끝에서부터 표현과 읽기가 같은 가나를 떼면 한자 줄기와 그 읽기가 남는다
  let n = 0;
  while (n < expression.length && KANA_TAIL.test(expression.at(-1 - n)!) && expression.at(-1 - n) === reading.at(-1 - n)) n++;
  const stem = expression.slice(0, expression.length - n);
  const read = reading.slice(0, reading.length - n);
  // 来る와 良い는 활용하면 줄기 읽기가 바뀐다 (くる → きた, いい → よかった)
  const irregular = (stem.endsWith('来') && read.endsWith('く')) || (stem.endsWith('良') && read.endsWith('い'));
  if (!n || !stem || !read || irregular) return null;
  const tail = answer.slice(stem.length);
  return answer.startsWith(stem) && KANA_TAIL.test(tail) ? read + tail : null;
}

/** 빈칸의 정답에 읽는 법을 붙인다 (会議 (かいぎ)) */
export function answerWithReading(answer: string, item: { expression: string; reading?: string | null }): string {
  const reading = item.reading ? shownReading(readingOf(answer, item.expression, item.reading), answer) : null;
  return reading ? `${answer} (${reading})` : answer;
}

/** 앞뒤 빈칸을 떼고 이어진 빈칸은 하나로 (서버 save_tag와 같다) */
export const oneSpace = (s: string) => s.trim().replace(/\s+/g, ' ');

const QUOTES = ['""', '“”', '«»', '「」', '『』'];

/** 글을 통째로 감싼 따옴표나 짝이 없는 따옴표를 뗀다. 안쪽 낱말의 것(say "cheese")은 둔다 */
function unquote(s: string): string {
  for (const [open, close] of QUOTES) {
    const has = (x: string) => x.includes(open) || x.includes(close);
    if (s.length > 1 && s.startsWith(open) && s.endsWith(close) && !has(s.slice(1, -1))) return s.slice(1, -1);
    if (s.startsWith(open) && !s.slice(1).includes(close)) return s.slice(1);
    if (s.endsWith(close) && !s.slice(0, -1).includes(open)) return s.slice(0, -1);
  }
  return s;
}

/**
 * 직접 입력한 표현의 앞뒤 문장부호를 뗀다 (加油！, ¿Qué tal?, give up.). 남기면 이미 저장한 加油와 다른 표현이 된다
 *   끝의 마침표는 여러 낱말일 때만. 한 낱말(etc.)이나 안에 마침표가 더 있으면(a.m.) 줄임말일 수 있다
 */
export function bareExpression(x: string): string {
  let s = x.trim();
  for (let before = ''; s !== before; ) {
    before = s;
    s = unquote(s.replace(/^[\s¿¡]+|[\s!?！？。，、,;:]+$/g, ''));
    if (/^[^.]*\s[^.]*\.$/.test(s)) s = s.slice(0, -1);
  }
  return s || x.trim();
}
