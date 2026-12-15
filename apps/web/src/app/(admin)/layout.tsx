// 관리자 페이지 공통: 로그인·role 확인(서버) + 왼쪽 메뉴 (plan.md §13.4)
import Link from 'next/link';
import type { ReactNode } from 'react';

import { signOut } from '@/app/login/actions';
import { requireAdmin } from '@/lib/auth';
import { appSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

const METRICS: [string, string][] = [
  ['growth', '성장·활성'],
  ['onboarding', '온보딩'],
  ['capture', '입력 (H1)'],
  ['analysis', '분석 품질'],
  ['review', '검토 (H2)'],
  ['learning', '학습 (H4)'],
  ['notifications', '알림·설정 변경'],
  ['content', '콘텐츠'],
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const who = await requireAdmin();
  if (!who.ok)
    return (
      <main>
        <h1>403 · 관리자만 볼 수 있어요</h1>
        <p className="muted">{who.email} 계정에 app_metadata.role = &apos;admin&apos;이 없어요.</p>
        <form action={signOut}>
          <button type="submit">로그아웃</button>
        </form>
      </main>
    );
  const s = await appSettings();
  const excluded = [s.excludeDev ? '개발 계정' : null, s.excludedIds.length ? `직접 뺀 ${s.excludedIds.length}명` : null].filter(Boolean);
  return (
    <div className="shell">
      <nav className="nav">
        <h1>jupjup 관리자</h1>
        <Link href="/">오늘 요약</Link>
        <div className="group">지표</div>
        {METRICS.map(([k, label]) => (
          <Link key={k} href={`/metrics/${k}`}>
            {label}
          </Link>
        ))}
        <div className="group">데이터</div>
        <Link href="/users">사용자</Link>
        <Link href="/captures">캡처 원문</Link>
        <Link href="/costs">LLM 비용</Link>
        <Link href="/settings">설정</Link>
        <div className="who">{who.email}</div>
        <form action={signOut} style={{ margin: '8px' }}>
          <button type="submit">로그아웃</button>
        </form>
      </nav>
      <main>
        <div className="banner">
          통계 제외: {excluded.length ? excluded.join(' · ') : '없음 (모든 사용자 포함)'} · <Link href="/settings">바꾸기</Link>
        </div>
        {children}
      </main>
    </div>
  );
}
