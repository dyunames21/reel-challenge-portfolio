"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/utils/supabase/client";
import { getErrorMessage } from "@/lib/errorMessage";

export default function LoginPage() {
  const router = useRouter();
  const [instagramHandle, setInstagramHandle] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3500); };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const input = instagramHandle.trim();
    // 신규 유저는 실 이메일, 구버전 유저는 login_id@reel.app 형식
    const email = input.includes("@") ? input : `${input}@reel.app`;

    const { data, error: loginError } = await supabase.auth.signInWithPassword({ email, password });

    if (loginError) {
      setLoading(false);
      setError(getErrorMessage(loginError));
      return;
    }

    if (!data.session) {
      setLoading(false);
      setError("로그인 세션을 확인하지 못했습니다. 다시 시도해주세요.");
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("approval_status")
      .eq("id", data.user.id)
      .single();

    if (profileError || !profile) {
      setLoading(false);
      setError("프로필 정보를 불러오지 못했습니다.");
      return;
    }

    sessionStorage.removeItem("reel_view_ended_season");

    const status = profile.approval_status;
    if (status === "pending" || status === "rejected") {
      window.location.href = "/waiting";
    } else {
      window.location.href = "/dashboard";
    }
    setLoading(false);
  };

  return (
    <>
    <div style={{ minHeight: "100vh", background: "var(--md-background)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "10vh 16px 16px" }}>
      <div className="card" style={{ width: "100%", maxWidth: "420px", padding: "24px 32px 32px" }}>

        <div style={{ textAlign: "center", marginBottom: "20px" }}>
          <div style={{ fontSize: "22px", fontWeight: 900, color: "var(--md-on-surface)", marginBottom: "4px" }}>크리에이터 꼬박꼬박 클럽</div>
          <p style={{ fontSize: "13px", color: "var(--md-outline)", margin: 0 }}>계정에 로그인하세요</p>
        </div>

        <form onSubmit={handleLogin}>
          <div className="form-group">
            <label className="form-label">이메일 / 아이디</label>
            <input
              className="form-input"
              type="text"
              placeholder="가입 시 사용한 이메일"
              value={instagramHandle}
              onChange={e => setInstagramHandle(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">비밀번호</label>
            <div style={{ position: "relative" }}>
              <input
                className="form-input"
                type={showPw ? "text" : "password"}
                placeholder="••••••••"
                value={password}
                onChange={e => setPassword(e.target.value)}
                style={{ paddingRight: 40 }}
                required
              />
              <button type="button" onClick={() => setShowPw(p => !p)} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--md-outline)", padding: 4, display: "flex" }}>
                {showPw
                  ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                  : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                }
              </button>
            </div>
          </div>

          {error && <p className="msg-err">{error}</p>}

          <button
            type="submit"
            className="btn-primary"
            disabled={loading}
            style={{ opacity: loading ? 0.6 : 1, cursor: loading ? "not-allowed" : "pointer" }}
          >
            {loading ? "처리 중..." : "로그인"}
          </button>
        </form>

        <p style={{ marginTop: "16px", textAlign: "center", fontSize: "13px", color: "var(--md-outline)" }}>
          비밀번호를 잊으셨나요?{" "}
          <Link href="/forgot-password" style={{ color: "var(--md-primary)", textDecoration: "none", fontWeight: 500 }}>
            비밀번호 찾기
          </Link>
        </p>
        <p style={{ marginTop: "8px", textAlign: "center", fontSize: "13px", color: "var(--md-outline)" }}>
          계정이 없으신가요?{" "}
          <Link href="/signup" style={{ color: "var(--md-primary)", textDecoration: "none", fontWeight: 500 }}>
            회원가입
          </Link>
        </p>

      </div>
    </div>
    {toast && <div className="toast">{toast}</div>}
    </>
  );
}
