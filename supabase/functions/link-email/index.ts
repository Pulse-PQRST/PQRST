// POST /link-email  { email, password }  — 지금 익명 계정에 이메일·비밀번호를 붙인다 (백업)
//   확인 메일 없이 바로 붙인다(email_confirm). MVP라 제한된 사람만 쓰는 전제다
//   같은 user id 그대로라 기록이 이어지고, 다른 기기에서는 이메일·비밀번호로 로그인해 같은 기록에 들어온다
//   app_metadata.email_linked = true — 관리자 통계가 개발 계정(이메일 있는 계정)과 구분한다
//   인증: apikey(publishable) + Authorization: Bearer <사용자 JWT>
import { authenticateUser, json } from "../_shared/auth.ts";
import { LinkEmailError, linkErrorCode, parseLinkEmail } from "../_shared/link_email.ts";
import { withCors } from "../_shared/cors.ts";

export default withCors({
  async fetch(req: Request): Promise<Response> {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
    const auth = await authenticateUser(req);
    if (!auth.ok) return auth.response;
    const { admin, userId } = auth;

    try {
      const { email, password } = parseLinkEmail(await req.json().catch(() => null));
      const { data: cur, error: e1 } = await admin.auth.admin.getUserById(userId);
      if (e1 || !cur?.user) return json(404, { error: "user_not_found" });
      // 이미 이메일이 있는 계정(연결했거나 개발 계정)은 바꾸지 않음
      if (cur.user.email) return json(409, { error: "already_linked" });
      // 다른 계정이 이미 쓰는 이메일 — Admin API는 중복일 때 뭉뚱그린 오류만 줘서 먼저 확인
      const { data: taken, error: e2 } = await admin.rpc("auth_email_taken", { p_email: email });
      if (e2) throw e2;
      if (taken) return json(409, { error: "email_taken" });

      const { error } = await admin.auth.admin.updateUserById(userId, {
        email,
        password,
        email_confirm: true,
        // 기존 값(provider 등)은 두고 표시만 더함 — Admin API는 app_metadata를 통째로 바꾼다
        app_metadata: { ...(cur.user.app_metadata ?? {}), email_linked: true },
      });
      if (error) {
        const m = linkErrorCode(error);
        if (m.code === "internal") console.error(JSON.stringify({ fn: "link_email", error: error.message }));
        return json(m.status, { error: m.code });
      }
      return json(200, { email });
    } catch (e) {
      if (e instanceof LinkEmailError) return json(e.status, { error: e.code });
      console.error(JSON.stringify({ fn: "link_email", error: String(e) }));
      return json(500, { error: "internal" });
    }
  },
});
