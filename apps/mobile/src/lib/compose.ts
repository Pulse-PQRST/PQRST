// 작문 문제에 보일 글 — 써야 할 표현은 힌트를 열어야 나오니, 지시문에 들어 있으면 뺀다
//   기본 덱: "… 묻는 상황입니다. 'get to'를 넣어 한 문장을 써 보세요." → "… 묻는 상황입니다."
//   옛 AI 문제와 초기 덱은 문구가 제각각이다: "(take off 사용)", "…를 써서 영어로 한 문장 써 보세요.", "'arrive'를 사용하세요."
const USE = /넣어|넣고|사용|활용|이용|써서|포함/;
const WRITE = /(써|만들어|작성해)\s*(보세요|주세요)|쓰세요|작성하세요|만드세요|사용하세요|포함해 주세요/;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 상황만 남긴 지시문. 표현이 그래도 남으면 그 자리를 ___로 가린다 */
export function composeSituation(instruction: string, expression: string): string {
  const target = expression.trim().replace(/\.{3}/g, '…');
  const x = target && escape(target);
  const has = (s: string) => !!target && s.toLowerCase().includes(target.toLowerCase());
  // "(take off 사용)", "음식(comida)"
  let text = instruction
    .replace(/\.{3}/g, '…')
    .replace(/\s*\([^()]*\)/g, (m) => (/사용/.test(m) || has(m) ? '' : m))
    .trim();
  // 마지막 문장이 '~를 넣어 써 보세요'뿐이면 뺀다. 상황을 말하는 앞 문장이 있을 때만
  const cut = text.match(/^([\s\S]*[.!?])\s+([^.!?]+[.!?]?)$/);
  if (cut && USE.test(cut[2]) && WRITE.test(cut[2])) text = cut[1];
  if (!x) return text;
  // 문장 가운데의 "'prescindir de'를 사용해"
  const name = `(?:['‘"“「][^'’"”」]*${x}[^'’"”」]*['’"”」]|${x})`;
  const bare = /^[\p{Script=Latin}]/u.test(target) ? `(?<!\\p{L})${x}(?!\\p{Script=Latin})` : x;
  return text
    // i18n-ignore 문법 규칙
    .replace(new RegExp(`${name}(?:이라는|라는)?\\s*(?:표현|단어|말)?(?:을|를)?\\s*(?:넣어서?|사용해서?|사용하여|활용해서?|이용해서?|써서)\\s*`, 'giu'), '')
    .replace(new RegExp(bare, 'giu'), '___');
}
