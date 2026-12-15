// 플랫폼별 사용 (plan.md §11.1 지표 구분) — 앱 이벤트 props.platform: ios | web | android
//   view를 새로 만들지 않고(DB 변경 없음) 최근 N일 app_opened를 secret 키로 직접 읽어 서버에서 센다.
//   12/13 웹 배포 전 이벤트엔 platform이 없음 → 'ios'로 셈 (그때까지 앱은 iOS뿐)
import 'server-only';

import { adminDb, views } from './supabase/admin';

export type PlatformRow = { platform: string; users: number; opens: number; [k: string]: unknown };

export async function platformUsage(days = 7): Promise<{ rows: PlatformRow[]; error: { message: string } | null; capped: boolean }> {
  const LIMIT = 5000;
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const [{ data, error }, ex] = await Promise.all([
    adminDb().from('events').select('user_id, platform:props->>platform').eq('name', 'app_opened').gte('created_at', since).limit(LIMIT),
    views().from('excluded_users').select('user_id'), // 통계 제외 (v2 마이그레이션 전이면 에러 → 안 거름)
  ]);
  const excluded = new Set(((ex.data ?? []) as { user_id: string }[]).map((r) => r.user_id));
  const by = new Map<string, { users: Set<string>; opens: number }>();
  for (const r of (data ?? []) as { user_id: string; platform: string | null }[]) {
    if (excluded.has(r.user_id)) continue;
    const p = r.platform ?? 'ios';
    const cur = by.get(p) ?? { users: new Set<string>(), opens: 0 };
    cur.users.add(r.user_id);
    cur.opens += 1;
    by.set(p, cur);
  }
  const order = ['ios', 'web', 'android'];
  const rank = (p: string) => (order.includes(p) ? order.indexOf(p) : order.length);
  const rows = [...by.entries()]
    .map(([platform, v]) => ({ platform, users: v.users.size, opens: v.opens }))
    .sort((a, b) => rank(a.platform) - rank(b.platform));
  return { rows, error, capped: (data?.length ?? 0) >= LIMIT };
}
