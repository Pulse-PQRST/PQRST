// 뜻 단위 언어 정보 (마이그레이션 v3, schema.md §8) — senses.grammar · reading · tip
//   성 표기는 grammar.gender만 읽는다 (관사 글자로 추측하지 않음 → das가 '남성'으로 나오던 문제 해결, questions [F5])
export interface Grammar {
  gender?: string; // m · f · n
  article?: string;
  plural?: string;
  verb_class?: string; // ja: godan · ichidan · irregular
  adj_class?: string; // ja: i · na
  measure_word?: string; // zh 양사
}

const GENDER: Record<string, string> = { m: '남성', f: '여성', n: '중성' };
const GENDER_SHORT: Record<string, string> = { m: '남', f: '여', n: '중' };
const VERB_CLASS: Record<string, string> = { godan: '5단', ichidan: '1단', irregular: '불규칙' };
const ADJ_CLASS: Record<string, string> = { i: 'い형용사', na: 'な형용사' };

export function genderLabel(g?: Grammar | null, short = false): string | null {
  const k = g?.gender?.toLowerCase();
  if (!k) return null;
  return (short ? GENDER_SHORT : GENDER)[k] ?? null;
}

/** 품사 옆에 붙일 문법 한 조각: '복수 papeles' · '양사 本' · '5단' */
export function grammarExtras(g?: Grammar | null): string[] {
  if (!g) return [];
  const out: string[] = [];
  if (g.plural) out.push(`복수 ${g.plural}`);
  if (g.measure_word) out.push(`양사 ${g.measure_word}`);
  if (g.verb_class && VERB_CLASS[g.verb_class]) out.push(VERB_CLASS[g.verb_class]);
  if (g.adj_class && ADJ_CLASS[g.adj_class]) out.push(ADJ_CLASS[g.adj_class]);
  return out;
}

/** 관사 + 표현 ("la capital") — 관사는 grammar.article */
export function withArticle(text: string, g?: Grammar | null): string {
  return g?.article ? `${g.article} ${text}` : text;
}
