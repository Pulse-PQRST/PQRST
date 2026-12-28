// OAuth 동의 페이지 (Supabase Auth OAuth 2.1 서버의 authorization path = /oauth/consent)
//   Supabase가 ?authorization_id=… 로 보낸다 → 로그인(이메일·비밀번호) → 허용/거절 → Supabase가 준 redirect_url로 이동
//   설정은 config.js (build.mjs가 환경변수로 만든다 — 공개 값만: 프로젝트 URL, publishable 키)
//   supabase-js는 vendor/에 받아 둔 고정 버전을 쓴다 (비밀번호를 받는 페이지라 외부 스크립트를 부르지 않는다)
import { describeClient } from "./client.js";

const { createClient } = window.supabase;

const $ = (id) => document.getElementById(id);
const cfg = window.PQRST_CONFIG ?? {};
const authorizationId = new URLSearchParams(location.search).get("authorization_id");

function show(id) {
  for (const x of ["login", "consent"]) $(x).hidden = x !== id;
  $("status").hidden = true;
  $("error").hidden = true; // 앞 화면의 오류가 남지 않게
}
function fail(msg) {
  $("status").hidden = true;
  $("error").textContent = msg;
  $("error").hidden = false;
}
const OFFLINE = "연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도하세요.";
/** 다시 해 볼 만한 오류의 안내. 서버 오류(500번대)도 같은 이름으로 오고, 연결이 안 된 것은 status가 0이다 */
const retryText = (e) =>
  e?.name !== "AuthRetryableFetchError" ? null : e.status ? "서버에 문제가 생겼어요. 잠시 뒤 다시 시도하세요." : OFFLINE;
function busy(on) {
  for (const b of document.querySelectorAll("button")) b.disabled = on;
}

if (!cfg.supabaseUrl || !cfg.publishableKey) {
  $("status").textContent = "설정이 없어요 (config.js).";
} else if (!authorizationId) {
  $("status").textContent = "잘못된 주소예요. Claude에서 연결을 다시 시작하세요.";
} else {
  // 로그인은 이 화면을 닫으면 사라진다. 공용 PC의 다음 사람이 계정을 쓰지 못하게. 전에 남긴 로그인도 지운다
  try {
    for (const k of Object.keys(localStorage)) if (/^sb-.*-auth-token/.test(k)) localStorage.removeItem(k);
  } catch { /* 저장소를 막아 둔 브라우저 */ }
  const supabase = createClient(cfg.supabaseUrl, cfg.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  /** 이미 허용한 클라이언트가 돌아갈 주소 (연결 코드가 들어 있다) */
  let granted = null;

  async function load() {
    $("error").hidden = true;
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (retryText(userError)) return fail(retryText(userError));
    if (!user || user.is_anonymous) return show("login");

    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
    if (retryText(error)) return fail(retryText(error));
    if (error) {
      $("login").hidden = true; // 다시 로그인해도 소용없다
      return fail("연결 요청을 찾을 수 없어요. 만료됐을 수 있으니 Claude에서 다시 시작하세요.");
    }
    // 이미 허용한 클라이언트면 바로 돌아간다. 허용은 주소가 아니라 클라이언트마다 기억되므로, Claude가 아닌 주소면 다시 묻는다
    granted = !data.authorization_id && data.redirect_url ? data.redirect_url : null;
    const who = describeClient(granted ?? data.redirect_uri, data.client?.name);
    if (granted && !who.warning) return location.assign(granted);

    $("who").textContent = who.title;
    $("warning").textContent = who.warning ?? "";
    $("warning").hidden = !who.warning;
    $("target").textContent = who.target;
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
    if (error) {
      busy(false);
      return fail(
        error.code === "invalid_credentials"
          ? "이메일이나 비밀번호가 맞지 않아요."
          : "로그인하지 못했어요. 인터넷 연결을 확인하고 잠시 뒤 다시 시도하세요.",
      );
    }
    // 연결 요청을 불러올 때까지 버튼을 잠가 둔다
    await load().catch(() => fail("불러오지 못했어요. 새로고침해 보세요."));
    busy(false);
  });

  async function decide(approve) {
    if (granted) {
      if (approve) return location.assign(granted);
      $("consent").hidden = true;
      return fail("연결하지 않았어요. 이 창을 닫으세요.");
    }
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
    await supabase.auth.signOut({ scope: "local" });
    // 연결 요청은 처음 확인한 계정에 묶인다. 여기서 다시 로그인해도 그 요청을 찾지 못한다
    $("consent").hidden = true;
    fail("다른 계정으로 연결하려면 Claude에서 연결을 다시 시작한 뒤, 그 계정으로 로그인하세요.");
  });

  load().catch(() => fail("불러오지 못했어요. 새로고침해 보세요."));
}
