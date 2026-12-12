import { useEffect, useState } from 'react';
import { Button, View } from 'react-native';

import { Body, Screen, Sub, Title } from '@/components/ui';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

type Profile = { target_lang: string | null; level: string; streak_days: number };

// 홈 (뼈대). 지금은 서버 연결 확인용 — streak·검토할 표현·학습 시작은 F5·F6에서 채운다.
export default function Home() {
  const session = useSession();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    supabase
      .from('profiles')
      .select('target_lang, level, streak_days')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        setError(error ? error.message : data ? null : 'profiles 행이 없어요 (가입 트리거 확인).');
        setProfile(data);
      });
    return () => {
      alive = false;
    };
  }, [session.user.id, reloadKey]);

  return (
    <Screen>
      <Title>{profile ? `${profile.streak_days}일` : '…'}</Title>
      <Sub>연속 학습</Sub>

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Button title="검토할 표현" disabled onPress={() => {}} />
        <Button title="학습 시작" disabled onPress={() => {}} />
      </View>

      <View style={{ marginTop: 24, gap: 4 }}>
        <Sub>개발용 연결 확인</Sub>
        <Body>
          사용자 {session.user.id.slice(0, 8)}… {session.user.is_anonymous ? '(익명)' : ''}
        </Body>
        {profile && (
          <Body>
            학습 언어 {profile.target_lang ?? '미설정'} · 레벨 {profile.level}
          </Body>
        )}
        {error && <Body style={{ color: '#D70015' }}>{error}</Body>}
        <Button title="새로고침" onPress={() => setReloadKey((k) => k + 1)} />
      </View>
    </Screen>
  );
}
