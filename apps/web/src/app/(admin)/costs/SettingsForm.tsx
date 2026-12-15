'use client';
import { useActionState } from 'react';

import { saveSettings } from './actions';

export function SettingsForm({ usdKrw, budgetUsd }: { usdKrw: number | null; budgetUsd: number | null }) {
  const [msg, action, pending] = useActionState(saveSettings, null);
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
