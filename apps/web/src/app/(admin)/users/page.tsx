// 사용자 목록 (plan.md §13.4 /users)
import { ErrorBox, Table } from '@/components/ui';
import { day, dt, usd } from '@/lib/format';
import { views } from '@/lib/supabase/admin';

type Row = Record<string, unknown>;

export default async function Users() {
  const { data, error } = await views().from('users').select('*').order('created_at', { ascending: false }).limit(500);
  const rows = (data ?? []) as Row[];
  return (
    <>
      <h1>사용자</h1>
      <p className="muted">{rows.length}명 · 익명 계정은 ID 앞 8자리</p>
      <ErrorBox error={error} />
      <Table
        rows={rows}
        href={(r) => `/users/${r.user_id}`}
        columns={[
          { key: 'user_id', label: 'ID', render: (r) => (r.email ? String(r.email) : String(r.user_id).slice(0, 8)) },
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
