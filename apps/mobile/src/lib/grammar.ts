// 뜻의 문법 정보(senses.grammar)를 글자로 — 성, 복수, 활용, 관사
//   성 표기는 grammar.gender만 읽는다 (관사 글자로 추측하지 않음 — das처럼 틀림)
import { t } from '@/i18n';

export interface Grammar {
  gender?: string; // m · f · n
  article?: string;
  plural?: string;
  verb_class?: string; // ja: godan · ichidan · irregular
  adj_class?: string; // ja: i · na
  measure_word?: string; // zh 양사
}

const GENDER = t.lang.gender;
const GENDER_SHORT = t.lang.genderShort;
const VERB_CLASS = t.lang.verbClass;
const ADJ_CLASS = t.lang.adjClass;

/** 품사 이름. 우리말 이름이 없는 코드(other)는 보이지 않는다 */
export function posName(pos?: string | null): string | null {
  return (pos && t.lang.pos[pos.toLowerCase()]) || null;
}

export function genderLabel(g?: Grammar | null, short = false): string | null {
  const k = g?.gender?.toLowerCase();
  if (!k) return null;
  return (short ? GENDER_SHORT : GENDER)[k] ?? null;
}

/** 품사 옆에 붙일 문법 한 조각: '복수 papeles' · '양사 本' · '5단' */
export function grammarExtras(g?: Grammar | null): string[] {
  if (!g) return [];
  const out: string[] = [];
  if (g.plural) out.push(t.lang.plural(g.plural));
  if (g.measure_word) out.push(t.lang.measureWord(g.measure_word));
  if (g.verb_class && VERB_CLASS[g.verb_class]) out.push(VERB_CLASS[g.verb_class]);
  if (g.adj_class && ADJ_CLASS[g.adj_class]) out.push(ADJ_CLASS[g.adj_class]);
  return out;
}

/** 관사 + 표현 ("la capital", "l'eau") — 관사는 grammar.article. 아포스트로피로 끝나면 띄지 않고, 이미 붙어 있으면 다시 붙이지 않는다 (서버 text.ts와 같은 규칙) */
export function withArticle(text: string, g?: Grammar | null): string {
  if (!g?.article) return text;
  const lead = /['’]$/.test(g.article) ? g.article : `${g.article} `;
  return text.toLowerCase().startsWith(lead.toLowerCase()) ? text : lead + text;
}
