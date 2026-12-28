// 요미가나 — 문장을 만들 때 받은 낱말별 읽기를 문장 조각에 맞춘다 (quiz_items_v10, scripts/build-decks.ts)
import { hasHan, kataToHira } from "./text.ts";

/** 문장 조각. 이어 붙이면 원래 문장이고, 한자 조각에만 reading이 있다. quiz_items.prompt.furigana에 이 모양으로 남는다 */
export interface FuriganaPart {
  text: string;
  reading?: string;
}

const KANA = /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u;

/** 앞뒤에 겹치는 가나를 뗀다: 食べた/たべた → 食/た, お茶/おちゃ → 茶/ちゃ. start는 text에서 떼어낸 앞 글자 수 */
function trimKana(text: string, reading: string): { start: number; text: string; reading: string } {
  const t = kataToHira(text);
  const r = kataToHira(reading);
  let a = 0;
  while (a < t.length - 1 && a < r.length - 1 && !hasHan(t[a]) && t[a] === r[a]) a++;
  let b = 0;
  while (b < t.length - a - 1 && b < r.length - a - 1 && !hasHan(t.at(-1 - b)!) && t.at(-1 - b) === r.at(-1 - b)) b++;
  return { start: a, text: text.slice(a, text.length - b), reading: r.slice(a, r.length - b) };
}

/**
 * 가나로 쓴 답의 한자 표기를 정답 목록(forms)에서 찾는다: のりかえて → 乗り換えて.
 * 표현과 그 읽기(乗り換える/のりかえる)에서 한자마다의 읽기(乗=の, 換=か)를 뽑아 맞춰 본다.
 * 목록에는 다른 낱말도 있어서(都合의 じじょう) 딱 맞는 것이 없으면 null
 */
export function kanjiFor(kana: string, forms: string[], expression: string, reading: string): string | null {
  const han = /\p{Script=Han}+/gu;
  const pattern = kataToHira(expression).replace(/[\\^$.*+?()[\]{}|]/g, "\\$&").replace(han, "(.+?)");
  const parts = kataToHira(reading).match(new RegExp(`^${pattern}$`, "u"));
  if (!parts) return null;
  const readings = new Map((expression.match(han) ?? []).map((x, i) => [x, parts[i + 1]]));
  const read = (x: string) => kataToHira(x.replace(han, (h) => readings.get(h) ?? h));
  return forms.find((x) => hasHan(x) && read(x) === kataToHira(kana)) ?? null;
}

/** 표현을 한자로 끝나는 앞부분과 그 읽기로 나눈다: 間違える/まちがえる → 間違, まちが. 한자가 없거나 읽기와 맞지 않으면 null */
export function kanjiHead(expression: string, reading: string): { text: string; reading: string } | null {
  const text = expression.match(/^.*\p{Script=Han}/u)?.[0];
  if (!text) return null;
  const [tail, read] = [kataToHira(expression.slice(text.length)), kataToHira(reading)];
  if (!read.endsWith(tail) || read.length <= tail.length) return null;
  return { text, reading: read.slice(0, read.length - tail.length) };
}

/**
 * 낱말별 읽기를 문장 앞에서부터 차례로 찾아 붙인다.
 * 문장에 없는 낱말, 한자가 없는 낱말, 가나가 아닌 읽기는 버린다. 붙은 것이 하나도 없으면 null
 */
export function annotate(sentence: string, words: unknown): FuriganaPart[] | null {
  const out: FuriganaPart[] = [];
  let at = 0;
  const plain = (end: number) => {
    if (end > at) out.push({ text: sentence.slice(at, end) });
  };
  for (const w of Array.isArray(words) ? words : []) {
    const text = typeof w?.text === "string" ? w.text.trim() : "";
    const reading = typeof w?.reading === "string" ? w.reading.trim() : "";
    if (!hasHan(text) || !KANA.test(reading)) continue;
    const i = sentence.indexOf(text, at);
    if (i < 0) continue;
    const x = trimKana(text, reading);
    plain(i + x.start);
    out.push({ text: x.text, reading: x.reading });
    at = i + x.start + x.text.length;
  }
  if (!out.length) return null;
  plain(sentence.length);
  return out;
}

/**
 * 채운 문장의 조각 → 빈칸 문장의 조각. 정답 자리는 읽기까지 빼고 "___"로 바꾼다.
 * 문장이 서로 맞지 않거나 빈칸 밖에 읽기가 없으면 null
 */
export function blankFurigana(full: FuriganaPart[] | null | undefined, sentence: string): FuriganaPart[] | null {
  if (!full) return null;
  const text = full.map((p) => p.text).join("");
  const [before, after, more] = sentence.split("___");
  if (after === undefined || more !== undefined) return null;
  const end = text.length - after.length;
  if (end <= before.length || !text.startsWith(before) || !text.endsWith(after)) return null;

  const out: FuriganaPart[] = [];
  const add = (p: FuriganaPart) => {
    const last = out.at(-1);
    if (!p.text) return;
    if (last && !last.reading && !p.reading) last.text += p.text;
    else out.push({ ...p });
  };
  let at = 0;
  let blank = false;
  for (const p of full) {
    const to = at + p.text.length;
    if (to <= before.length || at >= end) add(p);
    else {
      // 정답과 걸친 조각은 밖의 글자만 남기고 읽기는 버린다
      add({ text: p.text.slice(0, Math.max(0, before.length - at)) });
      if (!blank) add({ text: "___" });
      blank = true;
      add({ text: p.text.slice(Math.max(0, end - at)) });
    }
    at = to;
  }
  return out.some((p) => p.reading) ? out : null;
}
