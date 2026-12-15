// 지표 묶음 (plan.md §13.2) — 성장·온보딩·입력·분석·검토·학습·알림·콘텐츠. 숫자는 admin view 그대로
import { notFound } from 'next/navigation';

import { TrendChart } from '@/components/Charts';
import { ErrorBox, Section, Stat, Table } from '@/components/ui';
import { dt, num, pct } from '@/lib/format';
import { views } from '@/lib/supabase/admin';

type Row = Record<string, unknown>;
const n = (v: unknown) => Number(v ?? 0);
const total = (rows: Row[], k: string) => rows.reduce((a, r) => a + n(r[k]), 0);

/** 같은 날짜 행을 합침 (capture_stats처럼 날짜·경로·언어로 나뉜 view) */
function byDay(rows: Row[], keys: string[]): Row[] {
  const m = new Map<string, Row>();
  for (const r of rows) {
    const d = String(r.day);
    const cur = m.get(d) ?? { day: d };
    for (const k of keys) cur[k] = n(cur[k]) + n(r[k]);
    m.set(d, cur);
  }
  return [...m.values()].sort((a, b) => String(a.day).localeCompare(String(b.day)));
}

const TITLES: Record<string, string> = {
  growth: '성장·활성',
  onboarding: '온보딩',
  capture: '입력 (H1)',
  analysis: '분석 품질·안정성',
  review: '검토 (H2)',
  learning: '학습 (H4)',
  notifications: '알림',
  content: '콘텐츠',
};

export default async function MetricsPage({ params }: { params: Promise<{ group: string }> }) {
  const { group } = await params;
  if (!TITLES[group]) notFound();
  return (
    <>
      <h1>{TITLES[group]}</h1>
      {group === 'growth' && <Growth />}
      {group === 'onboarding' && <Onboarding />}
      {group === 'capture' && <CaptureMetrics />}
      {group === 'analysis' && <Analysis />}
      {group === 'review' && <Review />}
      {group === 'learning' && <Learning />}
      {group === 'notifications' && <Notifications />}
      {group === 'content' && <Content />}
    </>
  );
}

async function Growth() {
  const [o, r] = await Promise.all([
    views().from('daily_overview').select('day, new_users, dau, wau').order('day'),
    views().from('retention_cohort').select('*').order('cohort_day', { ascending: false }).limit(30),
  ]);
  const days = (o.data ?? []) as Row[];
  return (
    <>
      <ErrorBox error={o.error ?? r.error} />
      <Section title="DAU · WAU · 신규 (90일)">
        <TrendChart
          data={days}
          x="day"
          series={[
            { key: 'dau', label: 'DAU' },
            { key: 'wau', label: 'WAU' },
            { key: 'new_users', label: '신규' },
          ]}
        />
      </Section>
      <Section title="가입일 묶음별 잔존 (D1·D3·D7)">
        <Table
          rows={(r.data ?? []) as Row[]}
          columns={[
            { key: 'cohort_day', label: '가입일' },
            { key: 'users', label: '가입', align: 'right' },
            { key: 'd1', label: 'D1', align: 'right', render: (x) => `${num(x.d1)} (${pct(x.d1, x.users)})` },
            { key: 'd3', label: 'D3', align: 'right', render: (x) => `${num(x.d3)} (${pct(x.d3, x.users)})` },
            { key: 'd7', label: 'D7', align: 'right', render: (x) => `${num(x.d7)} (${pct(x.d7, x.users)})` },
          ]}
        />
        <p className="muted">활동 = 앱 열기·공유 전송·검토 확정·퀴즈 완료·캡처 중 하나</p>
      </Section>
    </>
  );
}

async function Onboarding() {
  const { data, error } = await views().from('onboarding_funnel').select('*').order('step');
  const rows = (data ?? []) as Row[];
  const steps = ['0-1', '0-2', '0-3', '0-4', '0-5'];
  const users = (s: string, a: string) => n(rows.find((r) => r.step === s && r.action === a)?.users);
  const funnel = steps.map((s) => ({
    step: s,
    next: users(s, 'next'),
    back: users(s, 'back'),
    skip: users(s, 'skip'),
  }));
  return (
    <>
      <ErrorBox error={error} />
      <Section title="단계별 '다음' 누른 사용자 (0-2는 언어마다)">
        <TrendChart data={funnel} x="step" kind="bar" series={[{ key: 'next', label: '다음' }]} />
      </Section>
      <Table
        rows={funnel as Row[]}
        columns={[
          { key: 'step', label: '단계' },
          { key: 'next', label: '다음', align: 'right' },
          { key: 'back', label: '뒤로', align: 'right' },
          { key: 'skip', label: '건너뛰기', align: 'right' },
        ]}
      />
    </>
  );
}

async function CaptureMetrics() {
  const [f, c] = await Promise.all([
    views().from('share_funnel').select('*').order('day'),
    views().from('capture_stats').select('*'),
  ]);
  const funnel = (f.data ?? []) as Row[];
  const caps = (c.data ?? []) as Row[];
  const bySource = new Map<string, number>();
  const byLang = new Map<string, number>();
  for (const r of caps) {
    bySource.set(String(r.source), (bySource.get(String(r.source)) ?? 0) + n(r.total));
    byLang.set(String(r.lang), (byLang.get(String(r.lang)) ?? 0) + n(r.total));
  }
  return (
    <>
      <ErrorBox error={f.error ?? c.error} />
      <div className="stats">
        <Stat label="공유 열기 → 전송" value={pct(total(funnel, 'sent'), total(funnel, 'opened'))} sub={`${num(total(funnel, 'sent'))} / ${num(total(funnel, 'opened'))}`} />
        <Stat label="300자 초과" value={num(total(funnel, 'over_limit'))} />
        <Stat label="1-3 문장 고르기" value={num(total(funnel, 'selection'))} />
        <Stat label="취소" value={num(total(funnel, 'cancelled'))} sub={`실패 ${num(total(funnel, 'failed'))}`} />
        <Stat label="공유 뒤 앱 열기" value={num(total(funnel, 'app_opened_from_share'))} />
      </div>
      <Section title="공유 퍼널 (일별)">
        <TrendChart
          data={funnel}
          x="day"
          series={[
            { key: 'opened', label: '열기' },
            { key: 'sent', label: '전송' },
            { key: 'cancelled', label: '취소' },
          ]}
        />
      </Section>
      <div className="grid2">
        <Section title="경로별 캡처">
          <Table rows={[...bySource].map(([source, cnt]) => ({ source, cnt }))} columns={[{ key: 'source', label: '경로' }, { key: 'cnt', label: '건수', align: 'right' }]} />
        </Section>
        <Section title="언어별 캡처">
          <Table rows={[...byLang].map(([lang, cnt]) => ({ lang, cnt }))} columns={[{ key: 'lang', label: '언어' }, { key: 'cnt', label: '건수', align: 'right' }]} />
        </Section>
      </div>
    </>
  );
}

async function Analysis() {
  const [c, e] = await Promise.all([
    views().from('capture_stats').select('*'),
    views().from('analysis_errors').select('*').order('n', { ascending: false }),
  ]);
  const caps = (c.data ?? []) as Row[];
  const days = byDay(caps, ['total', 'done', 'failed', 'duplicate', 'stuck']);
  const all = total(caps, 'total');
  return (
    <>
      <ErrorBox error={c.error ?? e.error} />
      <div className="stats">
        <Stat label="성공(done+중복)" value={pct(total(caps, 'done') + total(caps, 'duplicate'), all)} sub={`${num(all)}건 중`} />
        <Stat label="실패" value={pct(total(caps, 'failed'), all)} sub={num(total(caps, 'failed'))} />
        <Stat label="분석 중 멈춤 (2분+)" value={num(total(caps, 'stuck'))} />
      </div>
      <Section title="일별 결과">
        <TrendChart
          data={days}
          x="day"
          kind="bar"
          series={[
            { key: 'done', label: '완료' },
            { key: 'duplicate', label: '중복' },
            { key: 'failed', label: '실패' },
          ]}
        />
      </Section>
      <div className="grid2">
        <Section title="분석 시간 (일·경로·언어별, 초)">
          <Table
            rows={[...caps].sort((a, b) => String(b.day).localeCompare(String(a.day))).slice(0, 30)}
            columns={[
              { key: 'day', label: '날짜' },
              { key: 'source', label: '경로' },
              { key: 'lang', label: '언어' },
              { key: 'total', label: '건수', align: 'right' },
              { key: 'p50_secs', label: 'p50', align: 'right' },
              { key: 'p95_secs', label: 'p95', align: 'right' },
            ]}
          />
          <p className="muted">#28 목표: 문장 하나 5초 이하</p>
        </Section>
        <Section title="실패 코드">
          <Table
            rows={(e.data ?? []) as Row[]}
            columns={[
              { key: 'error', label: '코드' },
              { key: 'n', label: '건수', align: 'right' },
              { key: 'last_at', label: '마지막', render: (r) => dt(r.last_at) },
            ]}
          />
        </Section>
      </div>
    </>
  );
}

async function Review() {
  const [r, s] = await Promise.all([
    views().from('review_quality').select('*').order('day'),
    views().from('sense_edits').select('*'),
  ]);
  const rows = (r.data ?? []) as Row[];
  const edits = (s.data ?? []) as Row[];
  const saved = total(rows, 'saved');
  return (
    <>
      <ErrorBox error={r.error ?? s.error} />
      <div className="stats">
        <Stat label="수정 없이 확정" value={pct(saved - total(rows, 'saved_edited'), saved)} sub={`확정 ${num(saved)}`} />
        <Stat label="버린 후보" value={pct(total(rows, 'discarded'), total(rows, 'candidates'))} />
        <Stat label="직접 입력" value={pct(total(rows, 'manual'), total(rows, 'candidates'))} sub={num(total(rows, 'manual'))} />
        <Stat label="쉬운 단어 펼쳐 저장" value={pct(total(rows, 'easy_saved'), total(rows, 'easy'))} />
        <Stat
          label="뜻 수정 (검토 · 9-4)"
          value={`${num(total(edits.filter((x) => x.where_ === 'review'), 'n'))} · ${num(total(edits.filter((x) => x.where_ === 'detail'), 'n'))}`}
        />
        <Stat label="검토 대기 후보" value={num(total(rows, 'pending'))} />
      </div>
      <Section title="후보 상태 (일별)">
        <TrendChart
          data={rows}
          x="day"
          kind="bar"
          series={[
            { key: 'saved', label: '저장' },
            { key: 'discarded', label: '버림' },
            { key: 'pending', label: '대기' },
          ]}
        />
      </Section>
    </>
  );
}

async function Learning() {
  const [q, c, s] = await Promise.all([
    views().from('quiz_stats').select('*'),
    views().from('card_states').select('*').order('state'),
    views().from('quiz_sessions_daily').select('*').order('day'),
  ]);
  const STATE = ['New', 'Learning', 'Review', 'Relearning'];
  const sessions = (s.data ?? []) as Row[];
  return (
    <>
      <ErrorBox error={q.error ?? c.error ?? s.error} />
      <div className="stats">
        <Stat label="퀴즈 시작 → 완료" value={pct(total(sessions, 'completed'), total(sessions, 'started'))} sub={`${num(total(sessions, 'completed'))} / ${num(total(sessions, 'started'))}`} />
      </div>
      <Section title="세션 (일별)">
        <TrendChart
          data={sessions}
          x="day"
          series={[
            { key: 'started', label: '시작' },
            { key: 'completed', label: '완료' },
          ]}
        />
      </Section>
      <div className="grid2">
        <Section title="유형별 정답률·풀이 시간">
          <Table
            rows={(q.data ?? []) as Row[]}
            columns={[
              { key: 'type', label: '유형' },
              { key: 'answered', label: '푼 수', align: 'right' },
              { key: 'accuracy', label: '정답률', align: 'right', render: (r) => (r.accuracy == null ? '—' : `${Math.round(n(r.accuracy) * 100)}%`) },
              { key: 'avg_latency_ms', label: '평균 ms', align: 'right' },
              { key: 'judged_rule', label: '규칙', align: 'right' },
              { key: 'judged_llm', label: 'LLM', align: 'right' },
              { key: 'judged_self', label: '자가', align: 'right' },
            ]}
          />
        </Section>
        <Section title="FSRS 카드 상태">
          <Table
            rows={(c.data ?? []) as Row[]}
            columns={[
              { key: 'state', label: '상태', render: (r) => STATE[n(r.state)] ?? String(r.state) },
              { key: 'cards', label: '카드', align: 'right' },
              { key: 'due_now', label: '밀린 복습', align: 'right' },
            ]}
          />
        </Section>
      </div>
    </>
  );
}

async function Notifications() {
  const [ns, f] = await Promise.all([
    views().from('notification_settings').select('*').maybeSingle(),
    views().from('share_funnel').select('day, app_opened_from_notification').order('day'),
  ]);
  const s = (ns.data ?? {}) as Row;
  return (
    <>
      <ErrorBox error={ns.error ?? f.error} />
      <div className="stats">
        <Stat label="알림 켬" value={pct(s.enabled, s.users)} sub={`${num(s.enabled)} / ${num(s.users)}`} />
        <Stat label="자동 시간대" value={pct(s.auto_time, s.users)} />
        <Stat label="직접 시간 추가" value={pct(s.custom_times, s.users)} />
        <Stat label="받지 않을 시간 설정" value={pct(s.quiet_set, s.users)} />
        <Stat label="0-4 건너뛰기" value={pct(s.skipped, s.users)} />
      </div>
      <Section title="알림 탭으로 앱 열기 (일별)">
        <TrendChart data={(f.data ?? []) as Row[]} x="day" kind="bar" series={[{ key: 'app_opened_from_notification', label: '알림으로 열기' }]} />
      </Section>
    </>
  );
}

async function Content() {
  const [c, t, l] = await Promise.all([
    views().from('content_levels').select('*').order('lang'),
    views().from('top_expressions').select('*').order('users', { ascending: false }).limit(30),
    views().from('level_changes').select('*').order('day', { ascending: false }).limit(50),
  ]);
  return (
    <>
      <ErrorBox error={c.error ?? t.error ?? l.error} />
      <Section title="언어·난이도별 저장 뜻 (사용자 레벨 대비)">
        <Table
          rows={(c.data ?? []) as Row[]}
          columns={[
            { key: 'lang', label: '언어' },
            { key: 'cefr_level', label: 'CEFR' },
            { key: 'senses', label: '뜻', align: 'right' },
            { key: 'easier', label: '쉬움', align: 'right' },
            { key: 'same', label: '비슷', align: 'right' },
            { key: 'harder', label: '어려움', align: 'right' },
          ]}
        />
      </Section>
      <div className="grid2">
        <Section title="인기 표현 (사용자 수)">
          <Table
            rows={(t.data ?? []) as Row[]}
            columns={[
              { key: 'norm_key', label: '표현' },
              { key: 'lang', label: '언어' },
              { key: 'users', label: '사용자', align: 'right' },
            ]}
          />
        </Section>
        <Section title="레벨 변경 (자동·수동)">
          <Table
            rows={(l.data ?? []) as Row[]}
            columns={[
              { key: 'day', label: '날짜' },
              { key: 'lang', label: '언어' },
              { key: 'reason', label: '이유' },
              { key: 'from_level', label: '전' },
              { key: 'to_level', label: '후' },
              { key: 'n', label: '수', align: 'right' },
            ]}
          />
        </Section>
      </div>
    </>
  );
}
