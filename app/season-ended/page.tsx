"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/utils/supabase/client";

type ChalInfo = { id: string; cohort: number | null };

export default function SeasonEndedPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [ownChal, setOwnChal] = useState<ChalInfo | null>(null);

  useEffect(() => {
    const check = async () => {
      const { data: sd } = await supabase.auth.getSession();
      if (!sd.session) { router.replace("/login"); return; }
      const uid = sd.session.user.id;

      const { data: profile } = await supabase.from("profiles").select("applied_challenge_id").eq("id", uid).single();
      const appliedId = (profile as any)?.applied_challenge_id ?? null;

      const [{ data: own }, { data: latest }] = await Promise.all([
        appliedId
          ? supabase.from("challenges").select("id, cohort").eq("id", appliedId).single()
          : Promise.resolve({ data: null }),
        supabase.from("challenges").select("id").order("cohort", { ascending: false }).limit(1).maybeSingle(),
      ]);

      const ownC = (own as ChalInfo) ?? null;
      const latestId = (latest as { id: string } | null)?.id ?? null;

      // 본인 소속 기수가 최신 기수라면 여기 있을 이유가 없으니 대시보드로 돌려보낸다.
      if (ownC && latestId && ownC.id === latestId) {
        router.replace("/dashboard");
        return;
      }

      setOwnChal(ownC);
      setLoading(false);
    };
    check();
  }, [router]);

  const handleLogout = async () => {
    sessionStorage.removeItem("reel_view_ended_season");
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const viewOwn = () => {
    sessionStorage.setItem("reel_view_ended_season", "1");
    router.push("/dashboard");
  };

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--md-background)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div className="card" style={{ width: "100%", maxWidth: "420px", padding: "32px", height: "240px", background: "var(--md-surface-2)" }} />
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--md-background)", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }}>
      <div className="card" style={{ width: "100%", maxWidth: "420px", padding: "40px 32px", textAlign: "center" }}>

        <i
          className="ti ti-flag"
          style={{ fontSize: "48px", color: "var(--md-primary)", display: "block", marginBottom: "16px" }}
        />

        <div style={{ fontSize: "20px", fontWeight: 600, color: "var(--md-on-surface)", marginBottom: "10px" }}>
          시즌이 종료되었습니다
        </div>

        <p style={{ fontSize: "13px", color: "var(--md-on-surface-variant)", lineHeight: 1.7, marginBottom: "28px" }}>
          참가하셨던 {ownChal?.cohort ? `${ownChal.cohort}기` : "챌린지"}가 종료됐어요.<br />
          이 계정은 그대로 유지되니 언제든 다시 볼 수 있어요.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <button
            onClick={viewOwn}
            style={{
              width: "100%", padding: "12px", borderRadius: "var(--md-shape-md)",
              background: "var(--md-gradient-primary)", border: "none",
              fontSize: "14px", fontWeight: 700, color: "#fff", cursor: "pointer",
            }}
          >
            {ownChal?.cohort ? `${ownChal.cohort}기` : "이전"} 페이지 들어가기
          </button>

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
    </div>
  );
}
