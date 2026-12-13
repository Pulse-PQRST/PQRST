# 관리자 웹 (plan.md §13)

Next.js 16 (App Router) on Vercel Hobby. 지표 대시보드 · 사용자 · 캡처 원문 열람 · LLM 비용. 앱 사용자 기능이 아니라서 기능 동결 대상 밖.

## 처음 한 번
1. **Supabase**
   - 대시보드 → Project Settings → Data API → *Exposed schemas*에 `admin` 추가 (로컬은 `supabase/config.jsonc`에 이미 있음)
   - 관리자 계정: Authentication → Users → Add user(이메일·비밀번호) → SQL Editor에서
     ```sql
     update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}' where email = '관리자@이메일';
     ```
2. **Vercel**: New Project → GitHub `HYE0NU/PQRST` → Root Directory `apps/web` → Environment Variables 3개 (`.env.example`)
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (공개)
   - `SUPABASE_SECRET_KEY` (서버 전용 — `NEXT_PUBLIC_` 붙이지 말 것)
   - PR마다 미리보기 주소가 생김

## 로컬
```bash
cd apps/web
cp .env.example .env.local   # 값 채우기 (커밋 금지)
npm install
npm run dev                  # http://localhost:3000 → /login
```

## 구조
| 경로 | 내용 | 데이터 |
| --- | --- | --- |
| `/login` | 이메일 로그인 | Supabase Auth (publishable 키 + 쿠키) |
| `/` | 오늘 요약 + 30일 추이 | `admin.daily_overview` |
| `/metrics/{growth,onboarding,capture,analysis,review,learning,notifications,content}` | §13.2 운영 지표 | `admin.*` view |
| `/users`, `/users/[id]` | 사용자 목록 · 타임라인 · 캡처 | `admin.users`, `admin.user_timeline` |
| `/captures`, `/captures/[id]` | 원문 · 이미지(signed URL 5분) · 후보 · 저장 결과 · LLM 출력 · llm_calls | `public.captures` 등 (secret 키) |
| `/costs` | 일·함수·모델·프롬프트·사용자별 비용, 월말 예상, 환율·하루 상한 설정 | `admin.llm_cost_daily`, `public.app_settings` |

- 권한: `(admin)/layout.tsx`가 서버에서 `app_metadata.role === 'admin'` 확인 (아니면 403). `proxy.ts`는 세션 쿠키 갱신만
- secret 키는 `src/lib/supabase/admin.ts`(`server-only`)에서만. CI가 `.next/static`에 없는지 검사
- view 정의: `supabase/migrations/20261213190000_admin_views.sql`, 테스트 `supabase/tests/db/admin_views.sql`
- 안 한 것(Should): 실패 캡처 다시 시도 버튼(지금 `/analyze`는 사용자 JWT만 받음), 프롬프트 버전별 추출 결과 나란히 비교
