// 지표 기간 선택 (?days=7|30|90|all) — 날짜(day)로 나뉜 view에만 적용. daily_overview는 원래 90일까지
export const PERIODS = [
  ['7', '7일'],
  ['30', '30일'],
  ['90', '90일'],
  ['all', '전체'],
] as const;
export type Period = (typeof PERIODS)[number][0];

export function parsePeriod(v: string | string[] | undefined): Period {
  const s = Array.isArray(v) ? v[0] : v;
  return (PERIODS.find(([k]) => k === s)?.[0] ?? '30') as Period;
}

/** 서울 날짜 'YYYY-MM-DD' — 오늘 포함 N일의 첫날. 전체면 null */
export function sinceDay(p: Period): string | null {
  if (p === 'all') return null;
  return new Date(Date.now() - (Number(p) - 1) * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
}

/** 지금부터 ms 전 ISO 시각 */
export function isoAgo(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

export function todaySeoul(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
}

/** 'YYYY-MM-DD' + n일 */
export function addDays(dayStr: string, n: number): string {
  const d = new Date(`${dayStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function periodLabel(p: Period): string {
  return PERIODS.find(([k]) => k === p)?.[1] ?? '';
}
