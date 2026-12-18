// 이메일 연결(백업) 요청 검사. 확인 메일 없이 바로 붙이므로 형식만 본다 (MVP, 제한된 사용자)
export class LinkEmailError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Supabase Auth 기본 최소 길이와 같다 */
export const PASSWORD_MIN = 6;

export function parseLinkEmail(body: unknown): { email: string; password: string } {
  // deno-lint-ignore no-explicit-any
  const b = body as any;
  const email = typeof b?.email === "string" ? b.email.trim().toLowerCase() : "";
  const password = typeof b?.password === "string" ? b.password : "";
  if (!EMAIL_RE.test(email) || email.length > 254) throw new LinkEmailError(400, "invalid_email");
  if (password.length < PASSWORD_MIN || password.length > 72) throw new LinkEmailError(400, "invalid_password");
  return { email, password };
}

/** Auth Admin API 오류 → 앱에 줄 코드 */
export function linkErrorCode(e: { code?: string; message?: string; status?: number } | null): {
  status: number;
  code: string;
} {
  const s = `${e?.code ?? ""} ${e?.message ?? ""}`;
  if (/email_exists|already (been )?registered|already exists/i.test(s)) return { status: 409, code: "email_taken" };
  if (/weak_password|password/i.test(s)) return { status: 400, code: "invalid_password" };
  return { status: 500, code: "internal" };
}
