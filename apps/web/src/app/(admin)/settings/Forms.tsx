'use client';
// 설정 폼 (useActionState로 결과 문구 표시)
import { useActionState } from 'react';

import type { AdaptiveLevel } from '@/lib/settings';

import { saveAdaptiveLevel, saveCostSettings, saveExcludeDev } from './actions';

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export function CostForm({ usdKrw, budgetUsd }: { usdKrw: number | null; budgetUsd: number | null }) {
  const [msg, action, pending] = useActionState(saveCostSettings, null);
  return (
    <form action={action} className="inline">
      <label>
        환율 (₩/$) <input name="usd_krw" type="number" step="0.01" defaultValue={usdKrw ?? ''} placeholder="예: 1400" size={8} />
      </label>
      <label>
        하루 상한 ($) <input name="llm_daily_budget_usd" type="number" step="0.01" min="0" defaultValue={budgetUsd ?? ''} size={6} />
      </label>
      <button type="submit" disabled={pending}>
        저장
      </button>
      {msg && <span className="muted">{msg}</span>}
    </form>
  );
}

export function ExcludeDevForm({ excludeDev }: { excludeDev: boolean }) {
  const [msg, action, pending] = useActionState(saveExcludeDev, null);
  return (
    <form action={action} className="inline">
      <label>
        <input type="checkbox" name="exclude_dev" defaultChecked={excludeDev} /> 개발 계정(이메일 로그인)을 통계에서 빼기
      </label>
      <button type="submit" disabled={pending}>
        저장
      </button>
      {msg && <span className="muted">{msg}</span>}
    </form>
  );
}

const FIELDS: { key: keyof AdaptiveLevel; label: string; hint: string; step: string }[] = [
  { key: 'min_graded', label: '판단 시작 채점 수', hint: '이 언어 채점(규칙·LLM)이 이만큼 쌓여야 판단', step: '1' },
  { key: 'window', label: '최근 몇 개로 정답률', hint: '최근 N개 채점의 정답률로 판단', step: '1' },
  { key: 'cooldown_days', label: '바꾼 뒤 쉬는 날', hint: '레벨이 바뀐 뒤 N일은 다시 안 바꿈', step: '1' },
  { key: 'cooldown_graded', label: '바꾼 뒤 새 채점 수', hint: '바뀐 뒤 새 채점 N개가 쌓여야 다시 판단', step: '1' },
  { key: 'up_accuracy', label: '올림: 정답률 ≥', hint: '0~1', step: '0.01' },
  { key: 'up_hard_min', label: '올림: 현재 레벨 이상 문제 수 ≥', hint: '최근 window 안에서', step: '1' },
  { key: 'up_hard_accuracy', label: '올림: 현재 레벨 이상 정답률 ≥', hint: '0~1', step: '0.01' },
  { key: 'down_accuracy', label: '내림: 정답률 <', hint: '이것만으로 내림 (0~1)', step: '0.01' },
  { key: 'down_soft_accuracy', label: '내림: 정답률 < (쉬운 단어 조건과 함께)', hint: '0~1', step: '0.01' },
  { key: 'down_easy_ratio', label: "내림: '쉬운 단어' 저장 비율 ≥", hint: '최근 확정 후보 중 (0~1)', step: '0.01' },
  { key: 'easy_window', label: "'쉬운 단어' 비율 볼 최근 후보 수", hint: '최근 확정 후보 N개', step: '1' },
];

export function AdaptiveForm({ value }: { value: AdaptiveLevel }) {
  const [msg, action, pending] = useActionState(saveAdaptiveLevel, null);
  return (
    <form action={action}>
      <div className="form-grid">
        {FIELDS.map((f) => (
          <label key={f.key}>
            {f.label}
            <input name={f.key} type="number" step={f.step} defaultValue={String(value[f.key])} />
            <small>
              {f.key} · {f.hint}
            </small>
          </label>
        ))}
        <label>
          최저 레벨
          <select name="min_level" defaultValue={String(value.min_level)}>
            {LEVELS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <small>min_level · 자동으로 이 아래로는 안 내림</small>
        </label>
        <label>
          최고 레벨
          <select name="max_level" defaultValue={String(value.max_level)}>
            {LEVELS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <small>max_level · 자동으로 이 위로는 안 올림</small>
        </label>
      </div>
      <div className="inline" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button type="submit" disabled={pending}>
          저장
        </button>
        {msg && <span className="muted">{msg}</span>}
      </div>
    </form>
  );
}
