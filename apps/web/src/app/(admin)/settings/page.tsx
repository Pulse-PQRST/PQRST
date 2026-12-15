// 관리자 설정 — 통계 제외(개발 계정·고른 사용자) · 적응형 레벨 수치(evaluate_level) · LLM 하루 상한·환율
import { ErrorBox, Section, Table } from '@/components/ui';
import { day } from '@/lib/format';
import { appSettings } from '@/lib/settings';
import { views } from '@/lib/supabase/admin';

import { setUserExcluded } from './actions';
import { AdaptiveForm, CostForm, ExcludeDevForm } from './Forms';

type Row = Record<string, unknown>;

export default async function Settings() {
  const [s, ex] = await Promise.all([
    appSettings(),
    views().from('users').select('user_id, email, created_at, captures, last_active, excluded').not('excluded', 'is', null).order('created_at', { ascending: false }),
  ]);
  const rows = (ex.data ?? []) as Row[];
  return (
    <>
      <h1>설정</h1>
      <p className="muted">app_settings에 저장 · 바꾸면 모든 관리자에게 바로 적용</p>

      <Section title="통계에서 뺄 사용자">
        <ExcludeDevForm excludeDev={s.excludeDev} />
        <p className="muted">
          빼면 지표·오늘 요약·잔존에서 빠지고, 사용자 목록에는 &apos;제외&apos;로 보여요. LLM 비용은 실제 지출이라 빼지 않아요. 익명 사용자는 사용자 상세에서 한 명씩 뺄 수 있어요.
        </p>
        <ErrorBox error={ex.error} />
        <Table
          rows={rows}
          href={(r) => `/users/${r.user_id}`}
          empty="빠진 사용자가 없어요"
          columns={[
            { key: 'user_id', label: '사용자', render: (r) => String(r.email ?? String(r.user_id).slice(0, 8)) },
            { key: 'excluded', label: '이유', render: (r) => (r.excluded === 'dev' ? '개발 계정' : '직접 뺌') },
            { key: 'captures', label: '캡처', align: 'right' },
            { key: 'last_active', label: '마지막 활동', render: (r) => day(r.last_active) },
            {
              key: 'act',
              label: '',
              render: (r) =>
                r.excluded === 'manual' ? (
                  <form action={setUserExcluded.bind(null, String(r.user_id), false)}>
                    <button type="submit" className="secondary">
                      다시 넣기
                    </button>
                  </form>
                ) : null,
            },
          ]}
        />
      </Section>

      <Section title="적응형 레벨 (자동 레벨 조정)">
        <p className="muted">퀴즈 세션을 마칠 때 evaluate_level이 이 수치로 레벨을 한 단계 올리거나 내려요. 레벨 변경 기록은 지표 &gt; 콘텐츠.</p>
        <AdaptiveForm value={s.adaptive} />
      </Section>

      <Section title="LLM 하루 상한 · 환율">
        <CostForm usdKrw={s.usdKrw} budgetUsd={s.budgetUsd} />
        <p className="muted">오늘(서울) 합계가 상한 이상이면 함수가 LLM을 부르지 않아요 (analyze → llm_budget_exceeded, 채점 → 규칙만)</p>
      </Section>
    </>
  );
}
