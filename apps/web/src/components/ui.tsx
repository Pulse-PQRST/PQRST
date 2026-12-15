// 표·카드 (서버 컴포넌트)
import Link from 'next/link';
import type { ReactNode } from 'react';

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub ? <div className="stat-sub">{sub}</div> : null}
    </div>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export interface Column<T> {
  key: string;
  label: string;
  render?: (row: T) => ReactNode;
  align?: 'right';
}

export function Table<T extends Record<string, unknown>>({
  rows,
  columns,
  href,
  empty = '데이터가 없어요',
}: {
  rows: T[];
  columns: Column<T>[];
  href?: (row: T) => string;
  empty?: string;
}) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.align === 'right' ? 'r' : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {columns.map((c, j) => {
                const v = c.render ? c.render(r) : (r[c.key] as ReactNode);
                return (
                  <td key={c.key} className={c.align === 'right' ? 'r' : undefined}>
                    {href && j === 0 ? <Link href={href(r)}>{v ?? '—'}</Link> : (v ?? '—')}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ErrorBox({ error }: { error: { message: string } | null | undefined }) {
  if (!error) return null;
  return (
    <p className="error">
      불러오지 못했어요: {error.message}
      {error.message.includes('schema') ? ' — 대시보드 API 설정 Exposed schemas에 admin이 있는지 확인' : ''}
      {/does not exist|Could not find/i.test(error.message) ? ' — 마이그레이션 20261215120000_admin_views_v2가 적용됐는지 확인' : ''}
    </p>
  );
}

/** 기간 고르기 (?days=) — 링크라 서버 컴포넌트 그대로 */
export function PeriodPicker({ base, current, options }: { base: string; current: string; options: readonly (readonly [string, string])[] }) {
  return (
    <nav className="period" aria-label="기간">
      {options.map(([k, label]) => (
        <Link key={k} href={`${base}?days=${k}`} className={k === current ? 'on' : undefined} aria-current={k === current ? 'page' : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** 확인할 것 — 있을 때만 */
export function Alerts({ items }: { items: { text: ReactNode; href?: string }[] }) {
  if (!items.length) return null;
  return (
    <ul className="alerts">
      {items.map((it, i) => (
        <li key={i}>{it.href ? <Link href={it.href}>{it.text}</Link> : it.text}</li>
      ))}
    </ul>
  );
}
