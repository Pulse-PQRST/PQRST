// 뜻 단위 언어 정보 — senses.grammar · reading · tip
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

/** 관사 + 표현 ("la capital") — 관사는 grammar.article */
export function withArticle(text: string, g?: Grammar | null): string {
  return g?.article ? `${g.article} ${text}` : text;
}
