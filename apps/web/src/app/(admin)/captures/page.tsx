// 캡처 원문·결과 열람 (plan.md §13.1 Must ③, §13.4 /captures) — 상태·실패 코드·경로·언어·프롬프트 버전 필터
//   개인정보: MVP 기간엔 동의·범위 검토 없이 열람, 정식 서비스 전 D8·D9와 같이 재검토
import Link from 'next/link';

import { ErrorBox, Table } from '@/components/ui';
import { dt } from '@/lib/format';
import { adminDb } from '@/lib/supabase/admin';

type Row = Record<string, unknown>;
const FILTERS = ['status', 'error', 'source', 'lang', 'prompt_version'] as const;
const OPTIONS: Record<(typeof FILTERS)[number], string[]> = {
  status: ['analyzing', 'done', 'failed', 'duplicate'],
  error: [],
  source: ['share_text', 'share_image', 'in_app_text', 'in_app_image', 'ask', 'llm_import'],
  lang: ['en', 'es', 'ja', 'zh'],
  prompt_version: [],
};

export default async function Captures({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  let q = adminDb()
    .from('captures')
    .select('id, user_id, created_at, analyzed_at, source, source_app, lang, status, error, prompt_version, raw_text, image_path')
    .order('created_at', { ascending: false })
    .limit(200);
  for (const f of FILTERS) if (sp[f]) q = q.eq(f, sp[f]!);
  const { data, error } = await q;
  const rows = (data ?? []) as Row[];
  const secs = (r: Row) =>
    r.analyzed_at ? `${((Date.parse(String(r.analyzed_at)) - Date.parse(String(r.created_at))) / 1000).toFixed(1)}s` : '—';
  return (
    <>
      <h1>캡처 원문</h1>
      <form className="inline" method="get">
        {FILTERS.map((f) =>
          OPTIONS[f].length ? (
            <select key={f} name={f} defaultValue={sp[f] ?? ''}>
              <option value="">{f}: 전체</option>
              {OPTIONS[f].map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : (
            <input key={f} name={f} placeholder={f} defaultValue={sp[f] ?? ''} size={14} />
          ),
        )}
        <button type="submit">거르기</button>
        <Link href="/captures">초기화</Link>
      </form>
      <p className="muted">최근 {rows.length}건</p>
      <ErrorBox error={error} />
      <Table
        rows={rows}
        href={(r) => `/captures/${r.id}`}
        columns={[
          { key: 'created_at', label: '시각', render: (r) => dt(r.created_at) },
          { key: 'status', label: '상태', render: (r) => <span className={`pill ${r.status}`}>{String(r.status)}</span> },
          { key: 'error', label: '실패 코드' },
          { key: 'source', label: '경로', render: (r) => `${r.source}${r.source_app ? ` · ${r.source_app}` : ''}` },
          { key: 'lang', label: '언어' },
          { key: 'secs', label: '분석', align: 'right', render: secs },
          { key: 'raw_text', label: '원문', render: (r) => (r.image_path ? '(이미지)' : String(r.raw_text ?? '').slice(0, 70)) },
          { key: 'user_id', label: '사용자', render: (r) => <Link href={`/users/${r.user_id}`}>{String(r.user_id).slice(0, 8)}</Link> },
        ]}
      />
    </>
  );
}
