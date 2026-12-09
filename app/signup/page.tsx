"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/utils/supabase/client";
import { getErrorMessage } from "@/lib/errorMessage";

type Challenge = {
  id: string;
  title: string;
};

export default function SignupPage() {
  const router = useRouter();

  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [challengesLoading, setChallengesLoading] = useState(true);
  const [selectedChallenge, setSelectedChallenge] = useState("");
  const [instagramHandle, setInstagramHandle] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [showPwConfirm, setShowPwConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from("challenges")
        .select("id, title")
        .eq("is_active", true)
        .order("created_at", { ascending: false });
      const list = (data as Challenge[]) ?? [];
      setChallenges(list);
      if (list.length > 0) setSelectedChallenge(list[0].id);
      setChallengesLoading(false);
    };
    load();
  }, []);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const handleSignup = async (e: FormEvent) => {
    e.preventDefault();
    const raw = instagramHandle.trim();
    const handle = raw.startsWith("@") ? raw : `@${raw}`;
    const displayName = raw.replace(/^@/, "");
    const emailTrimmed = email.trim().toLowerCase();

    if (!raw) { setError("인스타그램 계정명을 입력해주세요."); return; }
    if (!emailTrimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) { setError("올바른 이메일 주소를 입력해주세요."); return; }
    if (password.length < 6) { setError("비밀번호는 6자 이상이어야 합니다."); return; }
    if (password !== passwordConfirm) { setError("비밀번호가 일치하지 않습니다."); return; }
    if (!selectedChallenge) { setError("챌린지를 선택해주세요."); return; }

    setError(null);
    setLoading(true);

    // 이메일 중복 체크
    const { data: existing } = await supabase
      .from("profiles")
      .select("id")
      .eq("login_id", emailTrimmed)
      .maybeSingle();
    if (existing) {
      setError("이미 사용 중인 이메일이에요.");
      setLoading(false);
      return;
    }

    const { data, error: signupError } = await supabase.auth.signUp({
      email: emailTrimmed,
      password,
      options: {
        data: {
          login_id: emailTrimmed,
          instagram_handle: handle,
          username: displayName,
          applied_challenge_id: selectedChallenge || null,
          approval_status: "pending",
        },
      },
    });

    if (signupError) {
      setError(getErrorMessage(signupError));
      setLoading(false);
      return;
    }

    const userId = data.user?.id;
    if (!userId) {
      setError("회원가입 중 오류가 발생했습니다. 다시 시도해주세요.");
      setLoading(false);
      return;
    }

    if (!data.session) {
      setError("로그인 세션을 확인하지 못했습니다. 다시 시도해주세요.");
      setLoading(false);
      return;
    }

    await supabase.from("profiles").update({ login_id: emailTrimmed, email: emailTrimmed }).eq("id", userId);

    router.replace("/waiting");
  };

  const canSubmit = !loading && !challengesLoading && challenges.length > 0;

  return (
    <div style={{ minHeight: "100vh", background: "var(--md-background)", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }}>
      <div className="card" style={{ width: "100%", maxWidth: "420px", padding: "32px" }}>

        <div style={{ textAlign: "center", marginBottom: "28px" }}>
          <div className="sidebar-logo" style={{ justifyContent: "center", borderBottom: "none", padding: 0, marginBottom: "6px" }}>
            REEL CHALLENGE
          </div>
          <p style={{ fontSize: "13px", color: "var(--md-outline)" }}>가입 신청</p>
        </div>

        <form onSubmit={handleSignup}>
          <div className="form-group">
            <label className="form-label">챌린지 선택</label>
            {challengesLoading ? (
              <div className="form-input" style={{ color: "var(--md-outline)" }}>
                챌린지 불러오는 중...
              </div>
            ) : challenges.length === 0 ? (
              <div className="form-input" style={{ color: "var(--md-outline)" }}>
                현재 모집 중인 챌린지가 없습니다
              </div>
            ) : (
              <select
                className="form-input"
                value={selectedChallenge}
                onChange={e => setSelectedChallenge(e.target.value)}
                required
              >
                {challenges.map(c => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            )}
          </div>

          <div className="form-group">
            <label className="form-label">닉네임 (인스타 계정명)</label>
            <input
              className="form-input"
              type="text"
              placeholder="@ 제외 (예: my_account)"
              value={instagramHandle}
              onChange={e => setInstagramHandle(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">이메일 (로그인 아이디)</label>
            <input
              className="form-input"
              type="email"
              placeholder="example@naver.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">비밀번호</label>
            <div style={{ position: "relative" }}>
              <input
                className="form-input"
                type={showPw ? "text" : "password"}
                placeholder="6자 이상"
                value={password}
                onChange={e => setPassword(e.target.value)}
                style={{ paddingRight: 40 }}
                minLength={6}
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

          <div className="form-group">
            <label className="form-label">비밀번호 확인</label>
            <div style={{ position: "relative" }}>
              <input
                className="form-input"
                type={showPwConfirm ? "text" : "password"}
                placeholder="••••••••"
                value={passwordConfirm}
                onChange={e => setPasswordConfirm(e.target.value)}
                style={{ paddingRight: 40 }}
                required
              />
              <button type="button" onClick={() => setShowPwConfirm(p => !p)} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--md-outline)", padding: 4, display: "flex" }}>
                {showPwConfirm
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
            disabled={!canSubmit}
            style={{ opacity: !canSubmit ? 0.6 : 1, cursor: !canSubmit ? "not-allowed" : "pointer" }}
          >
            {loading ? "처리 중..." : "가입 신청"}
          </button>
        </form>

        <p style={{ marginTop: "20px", textAlign: "center", fontSize: "13px", color: "var(--md-outline)" }}>
          이미 계정이 있으신가요?{" "}
          <Link href="/login" style={{ color: "var(--md-primary)", textDecoration: "none", fontWeight: 500 }}>
            로그인
          </Link>
        </p>

      </div>
    </div>
  );
}
