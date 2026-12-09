import Link from "next/link";

// 임시 비밀번호 자동 발급은 본인 확인이 없어 중단했다 (app/api/forgot-password/route.ts 참고)
export default function ForgotPasswordPage() {
  return (
    <div style={{ minHeight: "100vh", background: "var(--md-background)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div className="card" style={{ width: "100%", maxWidth: 420, padding: 32 }}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div className="sidebar-logo" style={{ justifyContent: "center", borderBottom: "none", padding: 0, marginBottom: 6 }}>
            REEL CHALLENGE
          </div>
          <p style={{ fontSize: 13, color: "var(--md-outline)" }}>비밀번호 찾기</p>
        </div>

        <div style={{ background: "#F4F3FF", borderRadius: 14, padding: 20, fontSize: 14, lineHeight: 1.7, color: "var(--md-on-surface)", marginBottom: 20 }}>
          비밀번호를 잊으셨다면 <b>운영자에게 인스타그램 DM</b>으로 문의해주세요.<br />
          본인 확인 후 비밀번호를 재설정해드려요.
        </div>

        <Link href="/login">
          <button className="btn-primary" style={{ width: "100%" }}>
            로그인으로 돌아가기
          </button>
        </Link>
      </div>
    </div>
  );
}
