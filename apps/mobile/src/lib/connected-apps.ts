// 연결된 앱 — Claude에서 Pullin’ 계정을 허용한 것(OAuth). 목록과 끊기는 Supabase Auth가 준다 (docs/mcp.md)
//   끊으면 그 앱은 로그인을 연장하지 못하고, 이미 받은 토큰도 서버가 바로 막는다 (마이그레이션 20261227150000)
import { unknownHosts } from './oauth-hosts';
import { supabase } from './supabase';

export interface ConnectedApp {
  id: string;
  name: string;
  /** 연결 정보를 받는 곳. claude.ai면 null, 모르면 undefined (서버가 옛것이거나 주소를 못 받음) */
  from?: string | null;
  connectedAt: string;
}

export async function fetchConnectedApps(): Promise<ConnectedApp[]> {
  const [{ data, error }, uris] = await Promise.all([supabase.auth.oauth.listGrants(), supabase.rpc('connected_app_uris')]);
  if (error) throw error;
  const rows = (uris.data ?? []) as { client_id: string; redirect_uris: string }[];
  return (data ?? []).map((g) => {
    const row = rows.find((r) => r.client_id === g.client.id);
    return { id: g.client.id, name: g.client.name, from: row && unknownHosts(row.redirect_uris), connectedAt: g.granted_at };
  });
}

export async function disconnectApp(id: string): Promise<void> {
  const { error } = await supabase.auth.oauth.revokeGrant({ clientId: id });
  // 다른 기기에서 먼저 끊었으면 이미 없는 것 → 끊긴 것
  if (error && error.status !== 404) throw error;
}
