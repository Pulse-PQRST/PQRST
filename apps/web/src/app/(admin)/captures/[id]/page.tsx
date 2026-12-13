// 캡처 한 건 — 원문·이미지(signed URL, 짧은 만료)·후보·저장 결과·LLM 출력·관련 llm_calls (plan.md §13.4)
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ErrorBox, Section, Table } from '@/components/ui';
import { dt, usd } from '@/lib/format';
import { adminDb } from '@/lib/supabase/admin';

type Row = Record<string, unknown>;

export default async function CaptureDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = adminDb();
  const { data: cap, error } = await db.from('captures').select('*').eq('id', id).maybeSingle();
  if (!cap) notFound();
  const [cands, ctx, calls, img] = await Promise.all([
    db.from('candidates').select('*').eq('capture_id', id).order('position'),
    db.from('contexts').select('id, sentence, translation, is_truncated, saved_at, senses(meaning, cefr_level, grammar, reading, expressions(text, base_form))').eq('capture_id', id),
    db.from('llm_calls').select('*').eq('capture_id', id).order('created_at'),
    cap.image_path ? db.storage.from('captures').createSignedUrl(String(cap.image_path), 300) : Promise.resolve(null),
  ]);
  const signed = img && 'data' in img ? img.data?.signedUrl : null;
  return (
    <>
      <h1>캡처 {id.slice(0, 8)}</h1>
      <p className="muted">
        {dt(cap.created_at)} · <span className={`pill ${cap.status}`}>{String(cap.status)}</span> {cap.error ? `· ${cap.error}` : ''} · {String(cap.source)}
        {cap.source_app ? ` · ${cap.source_app}` : ''} · {String(cap.lang)} · {String(cap.prompt_version ?? '')} ·{' '}
        <Link href={`/users/${cap.user_id}`}>사용자 {String(cap.user_id).slice(0, 8)}</Link>
      </p>
      <ErrorBox error={error ?? cands.error ?? ctx.error ?? calls.error} />
      <Section title="원문">
        {signed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="capture" src={signed} alt="캡처 이미지" />
        ) : (
          <pre>{String(cap.raw_text ?? '')}</pre>
        )}
      </Section>
      <Section title="후보 (검토 탭)">
        <Table
          rows={(cands.data ?? []) as Row[]}
          columns={[
            { key: 'expression', label: '표현', render: (r) => `${r.expression}${r.base_form ? ` (${r.base_form})` : ''}` },
            { key: 'kind', label: '종류' },
            { key: 'state', label: '상태', render: (r) => `${r.state}${r.edited ? ' · 고침' : ''}${r.origin === 'manual' ? ' · 직접' : ''}` },
            { key: 'flags', label: '추천/쉬움', render: (r) => `${r.recommended ? '추천' : ''}${r.is_easy ? ' 쉬움' : ''}` },
            {
              key: 'senses',
              label: '뜻',
              render: (r) =>
                ((r.senses as Row[]) ?? [])
                  .map((s) => `${s.in_context ? '●' : '○'} ${s.meaning}${s.cefr ? ` ${s.cefr}` : ''}${s.reading ? ` [${s.reading}]` : ''}${s.matched_sense_id ? ' (기존)' : ''}`)
                  .join(' / '),
            },
            { key: 'context_sentence', label: '문맥', render: (r) => `${r.context_sentence ?? ''}${r.context_truncated ? ' (잘림)' : ''}` },
          ]}
        />
      </Section>
      <Section title="저장된 문맥">
        <Table
          rows={(ctx.data ?? []) as Row[]}
          columns={[
            { key: 'expr', label: '표현', render: (r) => { const s = r.senses as Row | null; const e = s?.expressions as Row | undefined; return String(e?.base_form ?? e?.text ?? ''); } },
            { key: 'meaning', label: '뜻', render: (r) => String((r.senses as Row | null)?.meaning ?? '') },
            { key: 'sentence', label: '문장', render: (r) => `${r.sentence ?? '(문장 없음)'}${r.is_truncated ? ' (잘림)' : ''}` },
            { key: 'translation', label: '번역' },
            { key: 'saved_at', label: '저장', render: (r) => dt(r.saved_at) },
          ]}
        />
      </Section>
      <Section title="LLM 호출">
        <Table
          rows={(calls.data ?? []) as Row[]}
          columns={[
            { key: 'created_at', label: '시각', render: (r) => dt(r.created_at) },
            { key: 'fn', label: '함수' },
            { key: 'effort', label: 'effort' },
            { key: 'prompt_version', label: '프롬프트' },
            { key: 'tokens', label: '토큰 in/out', align: 'right', render: (r) => `${r.input_tokens}/${r.output_tokens}` },
            { key: 'latency_ms', label: 'ms', align: 'right' },
            { key: 'ok', label: '결과', render: (r) => (r.ok ? 'ok' : String(r.error_code)) },
            { key: 'cost_usd', label: '비용', align: 'right', render: (r) => usd(r.cost_usd) },
          ]}
        />
      </Section>
      <Section title="LLM 원본 출력 (D8, MVP 기간 한정)">
        <pre>{JSON.stringify(cap.llm_output, null, 2)}</pre>
      </Section>
    </>
  );
}
