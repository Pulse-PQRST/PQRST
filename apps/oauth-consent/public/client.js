// 허용하면 권한이 어디로 가는지 (app.js가 화면에 그린다)
//   연결을 요청한 쪽의 이름은 누구나 마음대로 적어 등록할 수 있다. 그래서 이름이 아니라 받는 주소로 판단한다.
const CLAUDE_HOSTS = ["claude.ai", "claude.com"];
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/** @returns {{ title: string, warning: string | null, target: string }} */
export function describeClient(redirectUri, name) {
  let url = null;
  try {
    url = new URL(redirectUri);
  } catch { /* 주소가 없거나 이상함 → 아래 경고 */ }
  const web = url?.protocol === "https:" || url?.protocol === "http:";

  if (url?.protocol === "https:" && !url.port && CLAUDE_HOSTS.includes(url.hostname)) {
    return { title: "Claude가 내 Pullin’ 계정을 쓰려고 해요.", warning: null, target: url.host };
  }
  if (web && LOCAL_HOSTS.includes(url.hostname)) {
    return {
      title: "이 컴퓨터의 앱이 내 Pullin’ 계정을 쓰려고 해요.",
      warning: "Claude Code처럼 이 컴퓨터에서 직접 연결을 시작했을 때만 허용하세요.",
      target: `이 컴퓨터 (${url.host})`,
    };
  }
  const target = web ? url.host : url ? `${url.protocol}//${url.host}` : "알 수 없는 곳";
  const said = String(name ?? "").trim().slice(0, 40);
  return {
    title: `${target}에서 내 Pullin’ 계정을 쓰려고 해요.`,
    warning: `Claude가 아니에요.${said ? ` 스스로 "${said}"라고 적었지만 확인되지 않았어요.` : ""} 허용하면 내 정보가 ${target}(으)로 전달돼요. 모르는 곳이면 거절하세요.`,
    target,
  };
}
