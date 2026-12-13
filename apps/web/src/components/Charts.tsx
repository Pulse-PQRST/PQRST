'use client';
// 추이 차트 (Recharts, plan.md §13.1 — BI 도구 안 씀). 흑백 위주 + 강조 1색
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const COLORS = ['#1a1a1a', '#2f6fde', '#d9822b', '#3f9e5a', '#b04ac9', '#8a8a8a'];

export interface Series {
  key: string;
  label: string;
}

export function TrendChart({
  data,
  x,
  series,
  kind = 'line',
  height = 220,
}: {
  data: Record<string, unknown>[];
  x: string;
  series: Series[];
  kind?: 'line' | 'bar';
  height?: number;
}) {
  if (!data.length) return <p className="muted">데이터가 없어요</p>;
  const Chart = kind === 'bar' ? BarChart : LineChart;
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <Chart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="#eee" vertical={false} />
          <XAxis dataKey={x} tick={{ fontSize: 11 }} tickFormatter={(v) => String(v).slice(5)} />
          <YAxis tick={{ fontSize: 11 }} allowDecimals />
          <Tooltip />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
          {series.map((s, i) =>
            kind === 'bar' ? (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={COLORS[i % COLORS.length]} stackId="a" />
            ) : (
              <Line key={s.key} dataKey={s.key} name={s.label} stroke={COLORS[i % COLORS.length]} dot={false} strokeWidth={2} />
            ),
          )}
        </Chart>
      </ResponsiveContainer>
    </div>
  );
}
