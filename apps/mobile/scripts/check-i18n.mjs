// 화면 코드에 한국어 문구가 남았는지 찾는다 (주석은 빼고 문자열·템플릿·JSX 글자만)
//   문구는 src/i18n/<언어>/에 둔다. 거기와 테스트 파일은 검사하지 않는다
//   node scripts/check-i18n.mjs          → 남은 문구 목록, 있으면 exit 1
//   node scripts/check-i18n.mjs --count  → 파일별 개수만
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const DIRS = ['src', 'targets'];
const SKIP = [/[\\/]i18n[\\/]/, /\.test\.tsx?$/, /\.d\.ts$/];
const HANGUL = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !SKIP.some((r) => r.test(p))) out.push(p);
  }
  return out;
}

const found = [];
for (const file of DIRS.flatMap((d) => walk(join(root, d)))) {
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (n) => {
    let s = null;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) s = n.text;
    else if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) s = n.text;
    else if (ts.isJsxText(n)) s = n.text.trim();
    if (s && HANGUL.test(s)) {
      const { line } = sf.getLineAndCharacterOfPosition(n.getStart());
      // 개발자만 보는 문구(설정 누락·잘못 쓴 훅 등)는 같은 줄이나 바로 윗줄에 `i18n-ignore`
      if (lines[line]?.includes('i18n-ignore') || lines[line - 1]?.includes('i18n-ignore')) return;
      found.push({ file: relative(root, file).replaceAll('\\', '/'), line: line + 1, s });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

if (process.argv.includes('--count')) {
  const by = new Map();
  for (const f of found) by.set(f.file, (by.get(f.file) ?? 0) + 1);
  for (const [f, n] of [...by].sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(4)} ${f}`);
  console.log(`${String(found.length).padStart(4)} 합계`);
} else {
  for (const f of found) console.log(`${f.file}:${f.line}  ${JSON.stringify(f.s)}`);
  if (found.length) console.error(`\n한국어 문구 ${found.length}개가 src/i18n 밖에 있어요`);
}
process.exit(found.length ? 1 : 0);
