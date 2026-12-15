// 사용자 상세 — 요약 + 타임라인(가입·캡처·검토·퀴즈·설정 변경) + 캡처 (plan.md §13.2 사용자 상세)
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ErrorBox, Section, Stat, Table } from '@/components/ui';
import { dt, num, usd } from '@/lib/format';
import { adminDb, views } from '@/lib/supabase/admin';

import { setUserExcluded } from '../../settings/actions';

type Row = Record<string, unknown>;

export default async function UserDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [u, t, c] = await Promise.all([
    views().from('users').select('*').eq('user_id', id).maybeSingle(),
    views().from('user_timeline').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(200),
    adminDb().from('captures').select('id, created_at, source, lang, status, error, raw_text').eq('user_id', id).order('created_at', { ascending: false }).limit(50),
  ]);
  if (!u.data) notFound();
  const user = u.data as Row;
  return (
    <>
      <h1>{user.email ? String(user.email) : `익명 ${id.slice(0, 8)}`}</h1>
      <div className="inline" style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '8px 0' }}>
        {user.excluded === 'dev' ? (
          <span className="muted">
            <span className="pill excluded">개발 계정</span> 통계에서 빠짐 — <Link href="/settings">설정</Link>에서 개발 계정 제외를 끄면 포함
          </span>
        ) : (
          <form action={setUserExcluded.bind(null, id, user.excluded !== 'manual')}>
            {user.excluded === 'manual' && <span className="pill excluded">통계 제외</span>}{' '}
            <button type="submit" className="secondary">
              {user.excluded === 'manual' ? '통계에 다시 넣기' : '통계에서 빼기 (테스트 계정 등)'}
            </button>
          </form>
        )}
        <span className="muted">ID {id}</span>
      </div>
      <p className="muted">
        가입 {dt(user.created_at)} · 온보딩 {dt(user.onboarded_at)} · 지금 언어 {String(user.target_lang ?? '—')} · {String(user.languages ?? '')}
      </p>
      <ErrorBox error={u.error ?? t.error ?? c.error} />
      <div className="stats">
        <Stat label="캡처" value={num(user.captures)} />
        <Stat label="표현" value={num(user.expressions)} />
        <Stat label="퀴즈 채점" value={num(user.reviews)} />
        <Stat label="streak" value={num(user.streak_days)} />
        <Stat label="출제량 · 자동 저장" value={`${num(user.quiz_size)} · ${user.auto_save ? '켬' : '끔'}`} />
        <Stat label="LLM 비용" value={usd(user.cost_usd)} />
      </div>
      <div className="grid2">
        <Section title="타임라인">
          <Table
            rows={(t.data ?? []) as Row[]}
            columns={[
              { key: 'created_at', label: '시각', render: (r) => dt(r.created_at) },
              { key: 'kind', label: '종류' },
              { key: 'props', label: '내용', render: (r) => <code>{JSON.stringify(r.props).slice(0, 140)}</code> },
            ]}
          />
        </Section>
        <Section title="캡처">
          <Table
            rows={(c.data ?? []) as Row[]}
            columns={[
              { key: 'created_at', label: '시각', render: (r) => <Link href={`/captures/${r.id}`}>{dt(r.created_at)}</Link> },
              { key: 'status', label: '상태', render: (r) => <span className={`pill ${r.status}`}>{String(r.status)}</span> },
              { key: 'raw_text', label: '원문', render: (r) => String(r.raw_text ?? '(이미지)').slice(0, 60) },
            ]}
          />
        </Section>
      </div>
    </>
  );
}
