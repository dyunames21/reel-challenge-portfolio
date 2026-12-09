export function getErrorMessage(error: unknown): string {
  if (!error) return "";
  const err = error as { message?: string; code?: string };
  if (err.message?.includes("fetch"))
    return "연결에 실패했습니다. 다시 시도해주세요.";
  if (err.message?.includes("Invalid login credentials") || err.message?.includes("invalid_credentials"))
    return "아이디 또는 비밀번호가 올바르지 않습니다.";
  if (err.message?.includes("Email not confirmed"))
    return "이메일 인증이 완료되지 않았습니다.";
  if (err.message?.includes("Too many requests") || err.message?.includes("over_email_send_rate_limit"))
    return "요청이 너무 많습니다. 잠시 후 다시 시도해주세요.";
  if (err.message?.includes("User not found"))
    return "존재하지 않는 계정입니다.";
  if (err.code === "23505")
    return "이미 제출한 미션입니다.";
  if (err.code === "42501" || err.message?.includes("policy"))
    return "권한이 없습니다.";
  if (err.code === "PGRST301" || err.message?.includes("JWT"))
    return "로그인이 필요합니다.";
  return "오류가 발생했습니다. 잠시 후 다시 시도해주세요.";
}
