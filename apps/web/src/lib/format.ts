// 숫자·날짜 표시 (한국어)
export const num = (v: unknown) => (v == null ? '—' : Number(v).toLocaleString('ko-KR'));
export const pct = (a: unknown, b: unknown) => {
  const x = Number(a);
  const y = Number(b);
  return y > 0 ? `${Math.round((x / y) * 100)}%` : '—';
};
export const usd = (v: unknown) => (v == null ? '—' : `$${Number(v).toFixed(Number(v) < 1 ? 4 : 2)}`);
export const krw = (v: unknown, rate: number | null) =>
  v == null || !rate ? '' : `₩${Math.round(Number(v) * rate).toLocaleString('ko-KR')}`;
export const dt = (v: unknown) =>
  v ? new Date(String(v)).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' }) : '—';
export const day = (v: unknown) => (v ? String(v).slice(5) : '');
