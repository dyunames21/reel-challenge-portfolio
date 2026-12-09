"use client";

import { useState } from "react";
import Link from "next/link";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    setError(null);

    const res = await fetch("/api/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim() }),
    });
    const data = await res.json();

    if (!res.ok) {
      setError(data.error ?? "오류가 발생했어요. 다시 시도해주세요.");
    } else {
      setTempPassword(data.tempPassword);
    }
    setLoading(false);
  };

  return (
    <div style={{ minHeight: "100vh", background: "var(--md-background)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div className="card" style={{ width: "100%", maxWidth: 420, padding: 32 }}>

        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div className="sidebar-logo" style={{ justifyContent: "center", borderBottom: "none", padding: 0, marginBottom: 6 }}>
            REEL CHALLENGE
          </div>
          <p style={{ fontSize: 13, color: "var(--md-outline)" }}>비밀번호 찾기</p>
        </div>

        {tempPassword ? (
          <div>
            <div style={{ background: "#F4F3FF", borderRadius: 14, padding: "20px", textAlign: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 13, color: "var(--md-outline)", marginBottom: 10 }}>임시 비밀번호</div>
              <div style={{
                fontSize: 24, fontWeight: 800, letterSpacing: 4, color: "var(--md-primary)",
                fontFamily: "monospace", background: "#fff", borderRadius: 10, padding: "12px 20px",
                border: "1.5px solid #D4CFFF",
              }}>
                {tempPassword}
              </div>
              <div style={{ fontSize: 12, color: "#E65100", marginTop: 12, fontWeight: 600 }}>
                ⚠️ 로그인 후 즉시 비밀번호를 변경해주세요
              </div>
            </div>
            <Link href="/login">
              <button className="btn-primary" style={{ width: "100%" }}>
                로그인하러 가기
              </button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div style={{ fontSize: 13, color: "var(--md-outline)", marginBottom: 20, lineHeight: 1.6 }}>
              가입 시 등록한 이메일(로그인 아이디)을 입력하면<br />임시 비밀번호를 발급해드려요.
            </div>

            <div className="form-group">
              <label className="form-label">이메일 (로그인 아이디)</label>
              <input
                className="form-input"
                type="email"
                placeholder="가입 시 등록한 이메일"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
              />
            </div>

            {error && <p className="msg-err">{error}</p>}

            <button
              type="submit"
              className="btn-primary"
              disabled={loading || !email.trim()}
              style={{ opacity: (loading || !email.trim()) ? 0.6 : 1 }}
            >
              {loading ? "확인 중..." : "임시 비밀번호 받기"}
            </button>
          </form>
        )}

        <p style={{ marginTop: 20, textAlign: "center", fontSize: 13, color: "var(--md-outline)" }}>
          <Link href="/login" style={{ color: "var(--md-primary)", textDecoration: "none", fontWeight: 500 }}>
            로그인으로 돌아가기
          </Link>
        </p>

        <p style={{ marginTop: 16, textAlign: "center", fontSize: 11, color: "var(--md-outline)", lineHeight: 1.6 }}>
          1기 멤버이거나 이메일 미등록 시<br />
          타미 인스타그램 DM으로 문의해주세요 🙏
        </p>

      </div>
    </div>
  );
}
