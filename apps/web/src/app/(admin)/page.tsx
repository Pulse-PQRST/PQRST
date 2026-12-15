// 오늘 요약 + 7·30일 추이 (plan.md §13.4 '/')
import { TrendChart } from '@/components/Charts';
import { Alerts, ErrorBox, Section, Stat, Table } from '@/components/ui';
import { krw, num, pct, usd } from '@/lib/format';
import { isoAgo } from '@/lib/period';
import { platformUsage } from '@/lib/platform';
import { appSettings } from '@/lib/settings';
import { adminDb, views } from '@/lib/supabase/admin';

type Day = {
  day: string;
  new_users: number;
  dau: number;
  wau: number;
  captures: number;
  captures_failed: number;
  reviews_confirmed: number;
  quizzes_completed: number;
  llm_cost_usd: number;
};

export default async function Overview() {
  const db = adminDb();
  const [{ data, error }, settings, platforms, stuck, failed24, llmToday] = await Promise.all([
    views().from('daily_overview').select('*').order('day', { ascending: true }),
    appSettings(),
    platformUsage(7),
    // 확인 필요 — 운영 상태라 통계 제외와 상관없이 전체
    db.from('captures').select('id', { count: 'exact', head: true }).eq('status', 'analyzing').lt('created_at', isoAgo(2 * 60_000)),
    db.from('captures').select('id', { count: 'exact', head: true }).eq('status', 'failed').gte('created_at', isoAgo(86_400_000)),
    db.from('llm_calls').select('ok').gte('created_at', isoAgo(86_400_000)).limit(5000),
  ]);
  const days = ((data ?? []) as Day[]).map((d) => ({ ...d, llm_cost_usd: Number(d.llm_cost_usd) }));
  const last30 = days.slice(-30);
  const today = days[days.length - 1];
  const sum = (k: keyof Day, n: number) => days.slice(-n).reduce((a, d) => a + Number(d[k] ?? 0), 0);
  const calls = (llmToday.data ?? []) as { ok: boolean }[];
  const llmFailed = calls.filter((c) => !c.ok).length;
  const budgetRatio = settings.budgetUsd && today ? today.llm_cost_usd / settings.budgetUsd : 0;
  const alerts = [
    stuck.count ? { text: `분석이 2분 넘게 멈춘 캡처 ${num(stuck.count)}건 — 사용자가 '다시 시도'를 눌러야 다시 분석돼요`, href: '/captures?status=analyzing' } : null,
    failed24.count ? { text: `최근 24시간 분석 실패 ${num(failed24.count)}건`, href: '/captures?status=failed' } : null,
    llmFailed ? { text: `최근 24시간 LLM 호출 실패 ${num(llmFailed)} / ${num(calls.length)}회`, href: '/costs' } : null,
    budgetRatio >= 0.8 ? { text: `오늘 LLM 비용이 하루 상한의 ${Math.round(budgetRatio * 100)}% — 넘으면 분석이 멈춰요`, href: '/settings' } : null,
  ].filter((x): x is { text: string; href: string } => x !== null);

  return (
    <>
      <h1>오늘 요약</h1>
      <p className="muted">Asia/Seoul 기준 · {today?.day ?? ''}</p>
      <ErrorBox error={error ?? stuck.error ?? failed24.error ?? llmToday.error} />
      <Alerts items={alerts} />
      {today && (
        <div className="stats">
          <Stat label="신규 가입" value={num(today.new_users)} sub={`7일 ${num(sum('new_users', 7))}`} />
          <Stat label="DAU / WAU" value={`${num(today.dau)} / ${num(today.wau)}`} sub={`DAU/WAU ${pct(today.dau, today.wau)}`} />
          <Stat label="캡처" value={num(today.captures)} sub={`실패 ${num(today.captures_failed)} (${pct(today.captures_failed, today.captures)})`} />
          <Stat label="검토 확정" value={num(today.reviews_confirmed)} sub={`7일 ${num(sum('reviews_confirmed', 7))}`} />
          <Stat label="퀴즈 완료" value={num(today.quizzes_completed)} sub={`7일 ${num(sum('quizzes_completed', 7))}`} />
          <Stat
            label="LLM 오늘"
            value={usd(today.llm_cost_usd)}
            sub={`상한 ${usd(settings.budgetUsd)} ${krw(today.llm_cost_usd, settings.usdKrw)}`}
          />
        </div>
      )}
      <div className="grid2">
        <Section title="활성 사용자 (30일)">
          <TrendChart data={last30} x="day" series={[{ key: 'dau', label: 'DAU' }, { key: 'new_users', label: '신규' }]} />
        </Section>
        <Section title="캡처 (30일)">
          <TrendChart
            data={last30.map((d) => ({ ...d, ok: d.captures - d.captures_failed }))}
            x="day"
            kind="bar"
            series={[{ key: 'ok', label: '성공·중복' }, { key: 'captures_failed', label: '실패' }]}
          />
        </Section>
        <Section title="검토 확정 · 퀴즈 완료 (30일)">
          <TrendChart
            data={last30}
            x="day"
            series={[{ key: 'reviews_confirmed', label: '검토 확정' }, { key: 'quizzes_completed', label: '퀴즈 완료' }]}
          />
        </Section>
        <Section title="LLM 비용 USD (30일, 전체 사용자)">
          <TrendChart data={last30} x="day" kind="bar" series={[{ key: 'llm_cost_usd', label: 'USD' }]} />
        </Section>
        <Section title="플랫폼별 (7일, 앱 열기 기준)">
          <ErrorBox error={platforms.error} />
          <Table
            rows={platforms.rows}
            columns={[
              { key: 'platform', label: '플랫폼' },
              { key: 'users', label: '사용자', align: 'right', render: (r) => num(r.users) },
              { key: 'opens', label: '앱 열기', align: 'right', render: (r) => num(r.opens) },
            ]}
          />
          <p className="muted">
            웹 배포 전 기록은 iOS로 셈{platforms.capped ? ' · 5,000건까지만 셈' : ''}
          </p>
        </Section>
      </div>
    </>
  );
}
