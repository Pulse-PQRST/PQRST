// 로그인 없이 부르는 DB 함수: iPhone 초대 신청(request_invite)과 문의(send_inquiry)
//   오류 이름은 supabase/migrations/*_invite_requests.sql, *_web_inquiry.sql과 같다
export const MESSAGES = {
  invalid_email: "이메일 주소를 다시 확인해 주세요",
  consent_required: "동의에 체크해야 보낼 수 있어요",
  body_required: "내용을 적어 주세요",
  body_too_long: "1000자까지만 보낼 수 있어요",
  daily_limit: "오늘은 더 받을 수 없어요. 내일 다시 보내거나 아래 메일로 알려 주세요",
  failed: "지금은 보낼 수 없어요. 잠시 뒤에 다시 보내거나 아래 메일로 알려 주세요",
};

const EMAIL = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/;

// 성공하면 null, 아니면 MESSAGES의 키
async function call(config, fn, params, fetchFn) {
  try {
    const res = await fetchFn(`${config.supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: config.publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) return null;
    const { message } = await res.json();
    return Object.hasOwn(MESSAGES, message) ? message : "failed";
  } catch {
    return "failed";
  }
}

export async function requestInvite(config, { email, consent }, fetchFn = fetch) {
  if (!EMAIL.test(email.trim())) return "invalid_email";
  if (!consent) return "consent_required";
  return call(config, "request_invite", { p_email: email.trim(), p_consent: true }, fetchFn);
}

export async function sendInquiry(config, { body, email, consent }, fetchFn = fetch) {
  if (!body.trim()) return "body_required";
  if (!EMAIL.test(email.trim())) return "invalid_email";
  if (!consent) return "consent_required";
  return call(config, "send_inquiry", { p_email: email.trim(), p_body: body.trim(), p_consent: true }, fetchFn);
}
