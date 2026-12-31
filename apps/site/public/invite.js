// iPhone 초대 신청. DB 함수 request_invite를 부른다 (supabase/migrations/*_invite_requests.sql)
export const MESSAGES = {
  invalid_email: "이메일 주소를 다시 확인해 줘",
  consent_required: "동의에 체크해야 초대를 보낼 수 있어",
  daily_limit: "오늘은 신청이 꽉 찼어. 내일 다시 해 줘",
  failed: "지금은 신청이 안 돼. 잠시 뒤에 다시 하거나 아래 메일로 알려 줘",
};

// 성공하면 null, 아니면 MESSAGES의 키
export async function requestInvite(config, email, consent, fetchFn = fetch) {
  if (!/^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(email.trim())) return "invalid_email";
  if (!consent) return "consent_required";
  try {
    const res = await fetchFn(`${config.supabaseUrl}/rest/v1/rpc/request_invite`, {
      method: "POST",
      headers: { apikey: config.publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify({ p_email: email.trim(), p_consent: true }),
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) return null;
    const { message } = await res.json();
    return Object.hasOwn(MESSAGES, message) ? message : "failed";
  } catch {
    return "failed";
  }
}
