// LLM 사용량·비용 (plan.md §13.2 비용, §13.4 /costs) — 학교 Anthropic Console을 못 봐서 우리 llm_calls로 계산
//   일별·함수별·모델별·프롬프트 버전별, 사용자당·캡처당, 실패 호출 비용, 이번 달 누계·월말 예상, 오늘 vs 하루 상한
import Link from 'next/link';

import { TrendChart } from '@/components/Charts';
import { ErrorBox, Section, Stat, Table } from '@/components/ui';
import { krw, num, usd } from '@/lib/format';
import { appSettings } from '@/lib/settings';
import { adminDb, views } from '@/lib/supabase/admin';

type Row = Record<string, unknown>;
const n = (v: unknown) => Number(v ?? 0);

function groupBy(rows: Row[], key: string) {
  const m = new Map<string, Row>();
  for (const r of rows) {
    const k = String(r[key] ?? '—');
    const cur = m.get(k) ?? { [key]: k, calls: 0, failed: 0, input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cost_usd: 0, failed_cost_usd: 0 };
    for (const f of ['calls', 'failed', 'input_tokens', 'output_tokens', 'cache_read_tokens', 'cost_usd', 'failed_cost_usd']) cur[f] = n(cur[f]) + n(r[f]);
    m.set(k, cur);
  }
  return [...m.values()].sort((a, b) => n(b.cost_usd) - n(a.cost_usd));
}

export default async function Costs() {
  const [{ data, error }, settings, users, caps, prices] = await Promise.all([
    views().from('llm_cost_daily').select('*').order('day'),
    appSettings(),
    views().from('users').select('user_id, email, cost_usd').order('cost_usd', { ascending: false }).limit(20),
    adminDb().from('captures').select('id', { count: 'exact', head: true }),
    adminDb().from('llm_prices').select('*').order('effective_from', { ascending: false }),
  ]);
  const rows = (data ?? []) as Row[];
  const rate = settings.usdKrw;
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const month = today.slice(0, 7);
  const dayOfMonth = Number(today.slice(8, 10));
  const daysInMonth = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate();
  const sum = (rs: Row[], k = 'cost_usd') => rs.reduce((a, r) => a + n(r[k]), 0);
  const todayCost = sum(rows.filter((r) => String(r.day) === today));
  const monthCost = sum(rows.filter((r) => String(r.day).startsWith(month)));
  const totalCost = sum(rows);
  const byDay = groupBy(rows, 'day').sort((a, b) => String(a.day).localeCompare(String(b.day)));
  const analyzeCalls = sum(rows.filter((r) => r.fn === 'analyze'), 'calls');

  const costCols = (key: string, label: string) => [
    { key, label },
    { key: 'calls', label: '호출', align: 'right' as const, render: (r: Row) => num(r.calls) },
    { key: 'failed', label: '실패', align: 'right' as const, render: (r: Row) => num(r.failed) },
    { key: 'tok', label: '토큰 in/out', align: 'right' as const, render: (r: Row) => `${num(r.input_tokens)} / ${num(r.output_tokens)}` },
    { key: 'cost_usd', label: 'USD', align: 'right' as const, render: (r: Row) => usd(r.cost_usd) },
    { key: 'krw', label: 'KRW', align: 'right' as const, render: (r: Row) => krw(r.cost_usd, rate) },
    { key: 'failed_cost_usd', label: '실패 비용', align: 'right' as const, render: (r: Row) => usd(r.failed_cost_usd) },
  ];

  return (
    <>
      <h1>LLM 비용</h1>
      <p className="muted">
        llm_calls 기록 기준 · 통계 제외 사용자도 포함(실제 지출) · 하루 상한·환율은 <Link href="/settings">설정</Link>
      </p>
      <ErrorBox error={error} />
      <div className="stats">
        <Stat label="오늘 / 하루 상한" value={`${usd(todayCost)} / ${usd(settings.budgetUsd)}`} sub={krw(todayCost, rate)} />
        <Stat label="이번 달" value={usd(monthCost)} sub={krw(monthCost, rate)} />
        <Stat label="월말 예상" value={usd(dayOfMonth ? (monthCost / dayOfMonth) * daysInMonth : 0)} sub={krw(dayOfMonth ? (monthCost / dayOfMonth) * daysInMonth : 0, rate)} />
        <Stat label="전체" value={usd(totalCost)} sub={`호출 ${num(sum(rows, 'calls'))}`} />
        <Stat label="캡처당 (전체 비용 / 캡처)" value={usd(caps.count ? totalCost / caps.count : 0)} sub={`analyze ${num(analyzeCalls)}회`} />
      </div>
      <Section title="일별 비용 (USD)">
        <TrendChart data={byDay} x="day" kind="bar" series={[{ key: 'cost_usd', label: 'USD' }]} />
      </Section>
      <div className="grid2">
        <Section title="함수별">
          <Table rows={groupBy(rows, 'fn')} columns={costCols('fn', '함수')} />
        </Section>
        <Section title="모델별">
          <Table rows={groupBy(rows, 'model')} columns={costCols('model', '모델')} />
        </Section>
      </div>
      <Section title="프롬프트 버전별 (#28 high→medium 비교: p50 latency는 지표 > 분석 품질)">
        <Table rows={groupBy(rows, 'prompt_version')} columns={costCols('prompt_version', '프롬프트')} />
      </Section>
      <Section title="사용자당 (상위 20)">
        <Table
          rows={(users.data ?? []) as Row[]}
          href={(r) => `/users/${r.user_id}`}
          columns={[
            { key: 'user_id', label: '사용자', render: (r) => String(r.email ?? String(r.user_id).slice(0, 8)) },
            { key: 'cost_usd', label: 'USD', align: 'right', render: (r) => usd(r.cost_usd) },
            { key: 'krw', label: 'KRW', align: 'right', render: (r) => krw(r.cost_usd, rate) },
          ]}
        />
      </Section>
      <Section title="가격표 (llm_prices, $/100만 토큰)">
        <ErrorBox error={prices.error} />
        <Table
          rows={(prices.data ?? []) as Row[]}
          columns={[
            { key: 'model', label: '모델' },
            { key: 'effective_from', label: '적용 시작' },
            { key: 'input', label: '입력', align: 'right' },
            { key: 'output', label: '출력', align: 'right' },
            { key: 'cache_read', label: '캐시 읽기', align: 'right' },
            { key: 'cache_write', label: '캐시 쓰기', align: 'right' },
            { key: 'long', label: '긴 입력 (기준·입력·출력)', align: 'right', render: (r) => (r.long_threshold ? `${num(r.long_threshold)}+ · ${r.long_input} · ${r.long_output}` : '—') },
          ]}
        />
        <p className="muted">호출할 때 그 시점 가격으로 cost_usd를 계산해 저장해요. 가격이 바뀌면 새 effective_from 행을 SQL로 추가</p>
      </Section>
    </>
  );
}
