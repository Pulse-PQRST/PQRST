// 지표 묶음 (plan.md §7) — 성장·온보딩·입력·분석·검토·학습·알림·콘텐츠. 숫자는 admin view 그대로
//   ?days=7|30|90|all — 날짜로 나뉜 view에만 적용, 나머지(누적·지금 상태)는 제목에 '전체 기간'·'지금'
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { TrendChart } from '@/components/Charts';
import { ErrorBox, PeriodPicker, Section, Stat, Table } from '@/components/ui';
import { dt, num, pct } from '@/lib/format';
import { addDays, parsePeriod, type Period, PERIODS, periodLabel, sinceDay, todaySeoul } from '@/lib/period';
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

/** 한 열로 묶어 합침 */
function groupSum(rows: Row[], key: string, keys: string[]): Row[] {
  const m = new Map<string, Row>();
  for (const r of rows) {
    const k = String(r[key] ?? '—');
    const cur = m.get(k) ?? { [key]: k };
    for (const f of keys) cur[f] = n(cur[f]) + n(r[f]);
    m.set(k, cur);
  }
  return [...m.values()].sort((a, b) => n(b[keys[0]]) - n(a[keys[0]]));
}

/** 기간 필터 (day 열) */
function inPeriod<T extends { gte: (c: string, v: string) => T }>(q: T, p: Period, col = 'day'): T {
  const s = sinceDay(p);
  return s ? q.gte(col, s) : q;
}

const TITLES: Record<string, string> = {
  growth: '성장·활성',
  onboarding: '온보딩',
  capture: '입력 (H1)',
  analysis: '분석 품질·안정성',
  review: '검토 (H2)',
  learning: '학습 (H4)',
  notifications: '알림·설정 변경',
  content: '콘텐츠',
};

export default async function MetricsPage({
  params,
  searchParams,
}: {
  params: Promise<{ group: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ group }, sp] = await Promise.all([params, searchParams]);
  if (!TITLES[group]) notFound();
  const p = parsePeriod(sp.days);
  return (
    <>
      <h1>{TITLES[group]}</h1>
      <PeriodPicker base={`/metrics/${group}`} current={p} options={PERIODS} />
      {group === 'growth' && <Growth p={p} />}
      {group === 'onboarding' && <Onboarding />}
      {group === 'capture' && <CaptureMetrics p={p} />}
      {group === 'analysis' && <Analysis p={p} />}
      {group === 'review' && <Review p={p} />}
      {group === 'learning' && <Learning p={p} />}
      {group === 'notifications' && <Notifications p={p} />}
      {group === 'content' && <Content p={p} />}
    </>
  );
}

async function Growth({ p }: { p: Period }) {
  const [o, r] = await Promise.all([
    inPeriod(views().from('daily_overview').select('day, new_users, dau, wau'), p).order('day'),
    inPeriod(views().from('retention_cohort').select('*'), p, 'cohort_day').order('cohort_day', { ascending: false }).limit(90),
  ]);
  const days = (o.data ?? []) as Row[];
  const cohorts = (r.data ?? []) as Row[];
  const today = todaySeoul();
  // D-N이 아직 안 온 묶음은 '—' (0%로 보이면 잔존이 낮아 보임)
  const ready = (c: Row, d: number) => addDays(String(c.cohort_day), d) <= today;
  const cell = (c: Row, k: string, d: number) => (ready(c, d) ? `${num(c[k])} (${pct(c[k], c.users)})` : '—');
  const avg = (k: string, d: number) => {
    const rs = cohorts.filter((c) => addDays(String(c.cohort_day), d) < today); // 그날이 끝난 묶음만
    return { v: pct(total(rs, k), total(rs, 'users')), base: total(rs, 'users') };
  };
  return (
    <>
      <ErrorBox error={o.error ?? r.error} />
      <div className="stats">
        {(
          [
            ['D1 활동', 'd1', 1],
            ['D3 활동', 'd3', 3],
            ['D7 활동', 'd7', 7],
            ['D1 퀴즈 완료', 'q1', 1],
            ['D3 퀴즈 완료', 'q3', 3],
            ['D7 퀴즈 완료', 'q7', 7],
          ] as const
        ).map(([label, k, d]) => {
          const a = avg(k, d);
          return <Stat key={k} label={label} value={a.v} sub={`그날이 지난 가입 ${num(a.base)}명 기준`} />;
        })}
      </div>
      <Section title={`DAU · WAU · 신규 (${p === 'all' ? '90일' : periodLabel(p)})`}>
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
      <Section title="가입일 묶음별 잔존 — 활동 · 퀴즈 완료 (H4)">
        <Table
          rows={cohorts}
          columns={[
            { key: 'cohort_day', label: '가입일' },
            { key: 'users', label: '가입', align: 'right' },
            { key: 'd1', label: 'D1 활동', align: 'right', render: (x) => cell(x, 'd1', 1) },
            { key: 'd3', label: 'D3 활동', align: 'right', render: (x) => cell(x, 'd3', 3) },
            { key: 'd7', label: 'D7 활동', align: 'right', render: (x) => cell(x, 'd7', 7) },
            { key: 'q1', label: 'D1 퀴즈', align: 'right', render: (x) => cell(x, 'q1', 1) },
            { key: 'q3', label: 'D3 퀴즈', align: 'right', render: (x) => cell(x, 'q3', 3) },
            { key: 'q7', label: 'D7 퀴즈', align: 'right', render: (x) => cell(x, 'q7', 7) },
          ]}
        />
        <p className="muted">
          활동 = 앱 열기·공유 전송·검토 확정·퀴즈 완료·캡처 중 하나 · 퀴즈 = 그날 퀴즈 세션을 끝까지 마침 · 정확히 N일째 하루만 봄 · &apos;—&apos;는 아직 그날이 안 옴
        </p>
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
  const start = users('0-1', 'next');
  return (
    <>
      <ErrorBox error={error} />
      <div className="stats">
        <Stat label="0-1 → 0-5 완료" value={pct(users('0-5', 'next'), start)} sub={`${num(users('0-5', 'next'))} / ${num(start)}명`} />
        <Stat label="0-4 알림 건너뛰기" value={pct(users('0-4', 'skip'), users('0-4', 'next') + users('0-4', 'skip'))} sub={`${num(users('0-4', 'skip'))}명`} />
      </div>
      <Section title="단계별 '다음' 누른 사용자 — 전체 기간 (0-2는 언어마다)">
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
      <p className="muted">onboarding_step 이벤트에 날짜별 view가 없어 기간 선택은 적용 안 됨</p>
    </>
  );
}

async function CaptureMetrics({ p }: { p: Period }) {
  const [f, c] = await Promise.all([
    inPeriod(views().from('share_funnel').select('*'), p).order('day'),
    inPeriod(views().from('capture_stats').select('*'), p),
  ]);
  const funnel = (f.data ?? []) as Row[];
  const caps = (c.data ?? []) as Row[];
  const sel = total(funnel, 'selection');
  return (
    <>
      <ErrorBox error={f.error ?? c.error} />
      <div className="stats">
        <Stat label="공유 열기 → 전송" value={pct(total(funnel, 'sent'), total(funnel, 'opened'))} sub={`${num(total(funnel, 'sent'))} / ${num(total(funnel, 'opened'))}`} />
        <Stat label="취소" value={pct(total(funnel, 'cancelled'), total(funnel, 'opened'))} sub={`${num(total(funnel, 'cancelled'))}건 · 실패 ${num(total(funnel, 'failed'))}`} />
        <Stat label="300자 초과" value={num(total(funnel, 'over_limit'))} sub={`열기의 ${pct(total(funnel, 'over_limit'), total(funnel, 'opened'))}`} />
        <Stat
          label="1-3 고른 문장"
          value={sel ? `${(total(funnel, 'selection_sentences_selected') / sel).toFixed(1)} / ${(total(funnel, 'selection_sentences_total') / sel).toFixed(1)}` : '—'}
          sub={`평균 고름 / 전체 · ${num(sel)}회 · 직접 고침 ${num(total(funnel, 'selection_edited'))}`}
        />
        <Stat label="전송 뒤 앱 열기" value={pct(total(funnel, 'app_opened_from_share'), total(funnel, 'sent'))} sub={`${num(total(funnel, 'app_opened_from_share'))}회`} />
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
        <p className="muted">
          공유 시트의 열기·취소·고르기는 확장에 쌓였다가 앱을 열 때 올라와요(날짜는 실제 시각). 공유만 하고 앱을 아직 안 연 사람은 &apos;열기&apos;에서 빠져서, 최근 며칠은 전송률이 실제보다 높게 보일 수 있어요.
        </p>
      </Section>
      <div className="grid2">
        <Section title="경로별 캡처">
          <Table
            rows={groupSum(caps, 'source', ['total', 'failed'])}
            columns={[
              { key: 'source', label: '경로' },
              { key: 'total', label: '건수', align: 'right' },
              { key: 'failed', label: '실패', align: 'right', render: (r) => `${num(r.failed)} (${pct(r.failed, r.total)})` },
            ]}
          />
        </Section>
        <Section title="언어별 캡처">
          <Table
            rows={groupSum(caps, 'lang', ['total', 'failed'])}
            columns={[
              { key: 'lang', label: '언어' },
              { key: 'total', label: '건수', align: 'right' },
              { key: 'failed', label: '실패', align: 'right', render: (r) => `${num(r.failed)} (${pct(r.failed, r.total)})` },
            ]}
          />
        </Section>
      </div>
    </>
  );
}

async function Analysis({ p }: { p: Period }) {
  const [c, e, l] = await Promise.all([
    inPeriod(views().from('capture_stats').select('*'), p),
    views().from('analysis_errors').select('*').order('n', { ascending: false }),
    inPeriod(views().from('capture_latency_daily').select('*'), p).order('day'),
  ]);
  const caps = (c.data ?? []) as Row[];
  const days = byDay(caps, ['total', 'done', 'failed', 'duplicate', 'stuck']);
  const lat = (l.data ?? []) as Row[];
  const all = total(caps, 'total');
  const recent = lat.filter((r) => r.p50_secs != null).slice(-7);
  return (
    <>
      <ErrorBox error={c.error ?? e.error ?? l.error} />
      <div className="stats">
        <Stat label="성공(완료+중복)" value={pct(total(caps, 'done') + total(caps, 'duplicate'), all)} sub={`${num(all)}건 중`} />
        <Stat label="실패" value={pct(total(caps, 'failed'), all)} sub={num(total(caps, 'failed'))} />
        <Stat label="분석 중 멈춤 (2분+)" value={num(total(caps, 'stuck'))} sub="지금 analyzing 상태" />
        <Stat
          label="분석 시간 p50 (최근 7일 평균)"
          value={recent.length ? `${(recent.reduce((a, r) => a + n(r.p50_secs), 0) / recent.length).toFixed(1)}초` : '—'}
          sub="#28 목표: 문장 하나 5초 이하"
        />
      </div>
      <Section title="분석 시간 (일별 p50 · p95, 초)">
        <TrendChart
          data={lat}
          x="day"
          series={[
            { key: 'p50_secs', label: 'p50' },
            { key: 'p95_secs', label: 'p95' },
          ]}
        />
      </Section>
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
      <Section title="실패 코드 — 전체 기간">
        <Table
          rows={(e.data ?? []) as Row[]}
          columns={[
            { key: 'error', label: '코드', render: (r) => <Link href={`/captures?status=failed&error=${encodeURIComponent(String(r.error))}`}>{String(r.error)}</Link> },
            { key: 'n', label: '건수', align: 'right' },
            { key: 'last_at', label: '마지막', render: (r) => dt(r.last_at) },
          ]}
        />
        <p className="muted">코드를 누르면 그 실패 캡처 원문 목록으로</p>
      </Section>
    </>
  );
}

async function Review({ p }: { p: Period }) {
  const [r, s, sv] = await Promise.all([
    inPeriod(views().from('review_quality').select('*'), p).order('day'),
    inPeriod(views().from('sense_edits').select('*'), p),
    inPeriod(views().from('saves_daily').select('*'), p).order('day'),
  ]);
  const rows = (r.data ?? []) as Row[];
  const edits = (s.data ?? []) as Row[];
  const saves = (sv.data ?? []) as Row[];
  const saved = total(rows, 'saved');
  const newSenses = total(saves, 'senses_ai') + total(saves, 'senses_user');
  return (
    <>
      <ErrorBox error={r.error ?? s.error ?? sv.error} />
      <div className="stats">
        <Stat label="수정 없이 확정" value={pct(saved - total(rows, 'saved_edited'), saved)} sub={`확정 후보 ${num(saved)}`} />
        <Stat label="버린 후보" value={pct(total(rows, 'discarded'), total(rows, 'candidates'))} sub={num(total(rows, 'discarded'))} />
        <Stat label="직접 입력 후보" value={pct(total(rows, 'manual'), total(rows, 'candidates'))} sub={num(total(rows, 'manual'))} />
        <Stat label="쉬운 단어 펼쳐 저장" value={pct(total(rows, 'easy_saved'), total(rows, 'easy'))} sub={`쉬운 후보 ${num(total(rows, 'easy'))}`} />
        <Stat
          label="뜻 수정 (검토 · 9-4)"
          value={`${num(total(edits.filter((x) => x.where_ === 'review'), 'n'))} · ${num(total(edits.filter((x) => x.where_ === 'detail'), 'n'))}`}
        />
        <Stat label="직접 추가한 뜻" value={pct(total(saves, 'senses_user'), newSenses)} sub={`새 뜻 ${num(newSenses)} 중 ${num(total(saves, 'senses_user'))}`} />
        <Stat label="재저장 (이미 있던 뜻)" value={pct(total(saves, 'resaves'), total(saves, 'contexts_saved'))} sub={`저장 ${num(total(saves, 'contexts_saved'))} 중 ${num(total(saves, 'resaves'))}`} />
        <Stat label="검토 대기 후보" value={num(total(rows, 'pending'))} sub="이 기간에 생긴 것 중" />
      </div>
      <Section title="후보 상태 (후보가 생긴 날 기준)">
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
      <Section title="저장 (일별)">
        <TrendChart
          data={saves}
          x="day"
          kind="bar"
          series={[
            { key: 'senses_ai', label: '새 뜻 (AI)' },
            { key: 'senses_user', label: '새 뜻 (직접)' },
            { key: 'resaves', label: '재저장' },
          ]}
        />
      </Section>
    </>
  );
}

async function Learning({ p }: { p: Period }) {
  const [q, c, s] = await Promise.all([
    views().from('quiz_stats').select('*'),
    views().from('card_states').select('*').order('state'),
    inPeriod(views().from('quiz_sessions_daily').select('*'), p).order('day'),
  ]);
  const STATE = ['New', 'Learning', 'Review', 'Relearning'];
  const sessions = (s.data ?? []) as Row[];
  const done = total(sessions, 'completed');
  return (
    <>
      <ErrorBox error={q.error ?? c.error ?? s.error} />
      <div className="stats">
        <Stat label="퀴즈 시작 → 완료" value={pct(done, total(sessions, 'started'))} sub={`${num(done)} / ${num(total(sessions, 'started'))}`} />
        <Stat
          label="세션당 문제 (완료)"
          value={done ? (sessions.reduce((a, r) => a + n(r.avg_seen) * n(r.completed), 0) / done).toFixed(1) : '—'}
        />
      </div>
      <Section title="세션 (일별)">
        <TrendChart
          data={sessions}
          x="day"
          series={[
            { key: 'started', label: '시작' },
            { key: 'completed', label: '완료' },
            { key: 'users_completed', label: '완료한 사용자' },
          ]}
        />
      </Section>
      <div className="grid2">
        <Section title="유형별 정답률·풀이 시간 — 전체 기간">
          <Table
            rows={(q.data ?? []) as Row[]}
            columns={[
              { key: 'type', label: '유형' },
              { key: 'answered', label: '푼 수', align: 'right' },
              { key: 'accuracy', label: '정답률', align: 'right', render: (r) => (r.accuracy == null ? '—' : `${Math.round(n(r.accuracy) * 100)}%`) },
              { key: 'avg_latency_ms', label: '평균 초', align: 'right', render: (r) => (r.avg_latency_ms == null ? '—' : (n(r.avg_latency_ms) / 1000).toFixed(1)) },
              { key: 'judged_rule', label: '규칙', align: 'right' },
              { key: 'judged_llm', label: 'LLM', align: 'right' },
              { key: 'judged_self', label: '자가', align: 'right' },
            ]}
          />
        </Section>
        <Section title="FSRS 카드 상태 — 지금">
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
      <p className="muted">D1·D3·D7 퀴즈 완료율은 성장·활성의 잔존 표에</p>
    </>
  );
}

const SETTING_LABELS: Record<string, string> = {
  quiz_size: '출제량',
  auto_save: '자동 저장',
  hide_easy: '쉬운 단어 숨기기',
  learning_langs: '학습 언어',
};

async function Notifications({ p }: { p: Period }) {
  const [ns, f, sc] = await Promise.all([
    views().from('notification_settings').select('*').maybeSingle(),
    inPeriod(views().from('share_funnel').select('day, app_opened_from_notification'), p).order('day'),
    views().from('setting_changes').select('*').order('n', { ascending: false }),
  ]);
  const s = (ns.data ?? {}) as Row;
  return (
    <>
      <ErrorBox error={ns.error ?? f.error ?? sc.error} />
      <div className="stats">
        <Stat label="알림 켬 — 지금" value={pct(s.enabled, s.users)} sub={`${num(s.enabled)} / ${num(s.users)} (온보딩 마친 사용자)`} />
        <Stat label="자동 시간대" value={pct(s.auto_time, s.users)} />
        <Stat label="직접 시간 추가" value={pct(s.custom_times, s.users)} />
        <Stat label="받지 않을 시간 설정" value={pct(s.quiet_set, s.users)} />
        <Stat label="알림으로 앱 열기" value={num(total((f.data ?? []) as Row[], 'app_opened_from_notification'))} sub={periodLabel(p)} />
      </div>
      <Section title="알림 탭으로 앱 열기 (일별)">
        <TrendChart data={(f.data ?? []) as Row[]} x="day" kind="bar" series={[{ key: 'app_opened_from_notification', label: '알림으로 열기' }]} />
      </Section>
      <Section title="설정 변경 — 전체 기간 (setting_changed)">
        <Table
          rows={(sc.data ?? []) as Row[]}
          empty="설정을 바꾼 기록이 없어요"
          columns={[
            {
              key: 'key',
              label: '설정',
              render: (r) => {
                const k = String(r.key);
                return SETTING_LABELS[k] ?? (k.startsWith('notification.') ? `알림 · ${k.slice(13)}` : k);
              },
            },
            { key: 'n', label: '횟수', align: 'right' },
            { key: 'users', label: '사용자', align: 'right' },
            { key: 'last_at', label: '마지막', render: (r) => dt(r.last_at) },
          ]}
        />
        <p className="muted">0-4 건너뛰기는 온보딩 화면에</p>
      </Section>
    </>
  );
}

async function Content({ p }: { p: Period }) {
  const [c, t, l] = await Promise.all([
    views().from('content_levels').select('*').order('lang'),
    views().from('top_expressions').select('*').order('users', { ascending: false }).limit(30),
    inPeriod(views().from('level_changes').select('*'), p).order('day', { ascending: false }).limit(100),
  ]);
  const levels = (c.data ?? []) as Row[];
  return (
    <>
      <ErrorBox error={c.error ?? t.error ?? l.error} />
      <div className="stats">
        <Stat label="레벨보다 쉬움 · 비슷 · 어려움" value={`${pct(total(levels, 'easier'), total(levels, 'senses'))} · ${pct(total(levels, 'same'), total(levels, 'senses'))} · ${pct(total(levels, 'harder'), total(levels, 'senses'))}`} sub={`저장 뜻 ${num(total(levels, 'senses'))}개 — 지금`} />
      </div>
      <Section title="언어·난이도별 저장 뜻 (사용자 레벨 대비) — 지금">
        <Table
          rows={levels}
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
        <Section title="인기 표현 — 지금">
          <Table
            rows={(t.data ?? []) as Row[]}
            columns={[
              { key: 'norm_key', label: '표현' },
              { key: 'lang', label: '언어' },
              { key: 'users', label: '사용자', align: 'right' },
            ]}
          />
        </Section>
        <Section title={`레벨 변경 (자동·수동) — ${periodLabel(p)}`}>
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
