"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/utils/supabase/client";

type WaitingProfile = {
  instagram_handle: string;
  approval_status: "pending" | "approved" | "rejected";
  applied_challenge_id: string | null;
};

type Challenge = {
  id: string;
  title: string;
};

export default function WaitingPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<WaitingProfile | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const { data: sd } = await supabase.auth.getSession();
      if (!sd.session) { router.replace("/login"); return; }

      const { data: prof } = await supabase
        .from("profiles")
        .select("instagram_handle, approval_status, applied_challenge_id")
        .eq("id", sd.session.user.id)
        .single();

      if (!prof) { router.replace("/login"); return; }

      if ((prof as WaitingProfile).approval_status === "approved") {
        router.replace("/dashboard");
        return;
      }

      setProfile(prof as WaitingProfile);

      if ((prof as WaitingProfile).applied_challenge_id) {
        const { data: chal } = await supabase
          .from("challenges")
          .select("id, title")
          .eq("id", (prof as WaitingProfile).applied_challenge_id!)
          .single();
        setChallenge((chal as Challenge) ?? null);
      }

      setLoading(false);
    };
    load();
  }, [router]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--md-background)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div className="card" style={{ width: "100%", maxWidth: "420px", padding: "32px", height: "240px", background: "var(--md-surface-2)" }} />
      </div>
    );
  }

  const isPending = profile?.approval_status === "pending";

  return (
    <div style={{ minHeight: "100vh", background: "var(--md-background)", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }}>
      <div className="card" style={{ width: "100%", maxWidth: "420px", padding: "40px 32px", textAlign: "center" }}>

        <i
          className={`ti ${isPending ? "ti-clock" : "ti-x"}`}
          style={{
            fontSize: "48px",
            color: isPending ? "var(--md-primary)" : "var(--md-error)",
            display: "block",
            marginBottom: "16px",
          }}
        />

        <div style={{ fontSize: "20px", fontWeight: 600, color: "var(--md-on-surface)", marginBottom: "10px" }}>
          {isPending ? "승인 대기 중" : "가입이 거절되었습니다"}
        </div>

        <p style={{ fontSize: "13px", color: "var(--md-on-surface-variant)", lineHeight: 1.7, marginBottom: "24px" }}>
          {isPending
            ? "관리자가 신청 내역을 확인 후 승인하면 입장할 수 있어요."
            : "자세한 내용은 운영진에게 문의해주세요."}
        </p>

        {isPending && (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "28px" }}>
            {challenge && (
              <div style={{ background: "var(--md-primary-container)", borderRadius: "8px", padding: "10px 16px" }}>
                <div style={{ fontSize: "11px", color: "var(--md-outline)", marginBottom: "2px" }}>신청 챌린지</div>
                <div style={{ fontSize: "13px", fontWeight: 500, color: "var(--md-primary)" }}>{challenge.title}</div>
              </div>
            )}
            <div style={{ background: "var(--md-surface-2)", borderRadius: "8px", padding: "10px 16px" }}>
              <div style={{ fontSize: "11px", color: "var(--md-outline)", marginBottom: "2px" }}>인스타그램</div>
              <div style={{ fontSize: "13px", fontWeight: 500, color: "var(--md-on-surface)" }}>
                {profile?.instagram_handle}
              </div>
            </div>
          </div>
        )}

        <button
          onClick={handleLogout}
          style={{
            width: "100%", padding: "11px", borderRadius: "var(--md-shape-md)",
            background: "transparent", border: "1px solid var(--md-outline-variant)",
            fontSize: "13px", fontWeight: 600, color: "var(--md-on-surface-variant)",
            cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px",
          }}
        >
          <i className="ti ti-arrow-left" style={{ fontSize: "14px" }} />
          다른 계정으로 로그인
        </button>

      </div>
    </div>
  );
}
