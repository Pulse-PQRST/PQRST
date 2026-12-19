// OAuth 동의 페이지 (Supabase Auth OAuth 2.1 서버의 authorization path = /oauth/consent)
//   Supabase가 ?authorization_id=… 로 보낸다 → 로그인(이메일·비밀번호) → 허용/거절 → Supabase가 준 redirect_url로 이동
//   설정은 config.js (build.mjs가 환경변수로 만든다 — 공개 값만: 프로젝트 URL, publishable 키)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const $ = (id) => document.getElementById(id);
const cfg = window.PQRST_CONFIG ?? {};
const authorizationId = new URLSearchParams(location.search).get("authorization_id");

function show(id) {
  for (const x of ["login", "consent"]) $(x).hidden = x !== id;
  $("status").hidden = true;
}
function fail(msg) {
  $("error").textContent = msg;
  $("error").hidden = false;
}
function busy(on) {
  for (const b of document.querySelectorAll("button")) b.disabled = on;
}

if (!cfg.supabaseUrl || !cfg.publishableKey) {
  $("status").textContent = "설정이 없어요 (config.js).";
} else if (!authorizationId) {
  $("status").textContent = "잘못된 주소예요. Claude에서 연결을 다시 시작하세요.";
} else {
  const supabase = createClient(cfg.supabaseUrl, cfg.publishableKey);

  async function load() {
    $("error").hidden = true;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.is_anonymous) return show("login");

    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
    if (error) return fail("연결 요청을 찾을 수 없어요. 만료됐을 수 있으니 Claude에서 다시 시작하세요.");
    // 이미 허용한 클라이언트면 바로 돌아감
    if (!data.authorization_id && data.redirect_url) return location.assign(data.redirect_url);

    $("client").textContent = data.client?.name || data.client?.client_name || "Claude";
    $("email").textContent = user.email ?? "";
    show("consent");
  }

  $("login").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const form = new FormData(ev.currentTarget);
    busy(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    });
    busy(false);
    if (error) return fail("이메일이나 비밀번호가 맞지 않아요.");
    await load();
  });

  async function decide(approve) {
    busy(true);
    const { data, error } = approve
      ? await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await supabase.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
    if (error || !data?.redirect_url) {
      busy(false);
      return fail("처리하지 못했어요. 잠시 뒤 다시 시도하세요.");
    }
    location.assign(data.redirect_url);
  }
  $("approve").addEventListener("click", () => decide(true));
  $("deny").addEventListener("click", () => decide(false));
  $("switch").addEventListener("click", async (ev) => {
    ev.preventDefault();
    await supabase.auth.signOut();
    show("login");
  });

  load().catch(() => fail("불러오지 못했어요. 새로고침해 보세요."));
}
