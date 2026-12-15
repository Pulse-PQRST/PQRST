// 사용자 목록 (plan.md §7 /users) — 검색(ID 앞자리·이메일)·정렬·필터(익명만·통계 제외)
import Link from 'next/link';

import { ErrorBox, Table } from '@/components/ui';
import { day, dt, usd } from '@/lib/format';
import { views } from '@/lib/supabase/admin';

type Row = Record<string, unknown>;

const SORTS = {
  created_at: '가입 최신',
  last_active: '마지막 활동',
  captures: '캡처 많은',
  expressions: '표현 많은',
  reviews: '퀴즈 많은',
  cost_usd: 'LLM 비용',
} as const;
type Sort = keyof typeof SORTS;

const SHOWS = { all: '모두', anon: '익명만 (실사용자)', excluded: '통계 제외만', included: '통계 포함만' } as const;
type Show = keyof typeof SHOWS;

export default async function Users({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const sort: Sort = sp.sort && sp.sort in SORTS ? (sp.sort as Sort) : 'created_at';
  const show: Show = sp.show && sp.show in SHOWS ? (sp.show as Show) : 'all';
  const q = (sp.q ?? '').trim().toLowerCase();

  let query = views().from('users').select('*').order(sort, { ascending: false, nullsFirst: false }).limit(500);
  if (show === 'anon') query = query.eq('is_anonymous', true);
  if (show === 'excluded') query = query.not('excluded', 'is', null);
  if (show === 'included') query = query.is('excluded', null);
  const { data, error } = await query;
  // uuid는 PostgREST에서 앞자리 검색이 안 돼서 서버에서 거름 (500명까지)
  const rows = ((data ?? []) as Row[]).filter(
    (r) => !q || String(r.user_id).startsWith(q) || String(r.email ?? '').toLowerCase().includes(q),
  );
  return (
    <>
      <h1>사용자</h1>
      <form className="inline" method="get">
        <input name="q" placeholder="ID 앞자리 · 이메일" defaultValue={sp.q ?? ''} size={18} />
        <select name="sort" defaultValue={sort}>
          {Object.entries(SORTS).map(([k, v]) => (
            <option key={k} value={k}>
              정렬: {v}
            </option>
          ))}
        </select>
        <select name="show" defaultValue={show}>
          {Object.entries(SHOWS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <button type="submit">보기</button>
        <Link href="/users">초기화</Link>
      </form>
      <p className="muted">{rows.length}명 · 익명 계정은 ID 앞 8자리 · 행을 누르면 타임라인</p>
      <ErrorBox error={error} />
      <Table
        rows={rows}
        href={(r) => `/users/${r.user_id}`}
        columns={[
          { key: 'user_id', label: 'ID', render: (r) => (r.email ? String(r.email) : String(r.user_id).slice(0, 8)) },
          {
            key: 'excluded',
            label: '',
            render: (r) => (r.excluded ? <span className="pill excluded">{r.excluded === 'dev' ? '개발' : '제외'}</span> : null),
          },
          { key: 'created_at', label: '가입', render: (r) => dt(r.created_at) },
          { key: 'languages', label: '언어·레벨' },
          { key: 'captures', label: '캡처', align: 'right' },
          { key: 'expressions', label: '표현', align: 'right' },
          { key: 'reviews', label: '퀴즈', align: 'right' },
          { key: 'streak_days', label: 'streak', align: 'right' },
          { key: 'last_active', label: '마지막 활동', render: (r) => day(r.last_active) },
          { key: 'cost_usd', label: 'LLM', align: 'right', render: (r) => usd(r.cost_usd) },
        ]}
      />
    </>
  );
}
