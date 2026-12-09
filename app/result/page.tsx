"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import { supabase } from "@/utils/supabase/client";
import { getLevel } from "@/lib/utils";
import { getDefaultEmoji } from "@/lib/emoji";
import EmojiAvatar from "@/components/EmojiAvatar";
import CreditModal, { type MySub } from "@/components/CreditModal";

type CreditOpenData = { creditCount: number; userId: string; mySubs: MySub[] };

type Profile = {
  id: string;
  username: string;
  instagram_handle: string;
  login_id: string;
  total_points: number;
  current_streak: number | null;
  max_streak: number | null;
  role: string | null;
  character_emoji: string | null;
  approved_at: string | null;
};

type Challenge = {
  id: string;
  title: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
  show_result: boolean;
};

type SubData = {
  id: string;
  user_id: string;
  status: string | null;
  mission_id: string | null;
  week_number: number | null;
  created_at: string;
  missions: { mission_type: string; week_number: number } | null;
};

type MvpData = {
  user_id: string;
};

function initials(name: string): string {
  return name.slice(0, 2).toUpperCase();
}

export default function ResultPage() {
  const router = useRouter();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [submissions, setSubmissions] = useState<SubData[]>([]);
  const [mvpAwards, setMvpAwards] = useState<MvpData[]>([]);
  const [me, setMe] = useState<Profile | null>(null);
  const [feedbackCounts, setFeedbackCounts] = useState<Record<string, number>>({});
  const [feedbacksByUserByWeek, setFeedbacksByUserByWeek] = useState<Record<string, Record<number, number>>>({});
  const [loading, setLoading] = useState(true);
  const [noData, setNoData] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditModalData, setCreditModalData] = useState<CreditOpenData | null>(null);

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();

      // 유저 프로필에서 role + applied_challenge_id 확인
      const { data: myProfile } = user?.id
        ? await supabase.from("profiles").select("role, applied_challenge_id").eq("id", user.id).single()
        : { data: null };

      const adminCheck = (myProfile as any)?.role === "admin";
      setIsAdmin(adminCheck);

      // 모든 유저: 자기 소속 기수(applied_challenge_id) 기준
      // applied_challenge_id 없으면 show_result=true 중 최신 기수 폴백
      const appliedId = (myProfile as any)?.applied_challenge_id ?? null;
      const chalQuery = appliedId
        ? supabase.from("challenges")
            .select("id, title, start_date, end_date, is_active, show_result")
            .eq("id", appliedId)
            .single()
        : supabase.from("challenges")
            .select("id, title, start_date, end_date, is_active, show_result")
            .eq("show_result", true)
            .order("end_date", { ascending: false })
            .limit(1)
            .maybeSingle();

      const { data: chal } = await chalQuery;

      if (!chal) { setNoData(true); setLoading(false); return; }

      setChallenge(chal as Challenge);

      if (!(chal as Challenge).show_result && !adminCheck) { setLoading(false); return; }
      const chalId = (chal as Challenge).id;

      const [{ data: memberRows }, { data: subs }, { data: mvp }] = await Promise.all([
        supabase.from("challenge_members").select("user_id").eq("challenge_id", chalId),
        supabase.from("submissions")
          .select("id, user_id, status, mission_id, week_number, created_at, missions(mission_type, week_number)")
          .eq("challenge_id", chalId)
          .limit(500),
        supabase.from("mvp_awards")
          .select("user_id")
          .limit(100),
      ]);

      const memberIds = ((memberRows ?? []) as { user_id: string }[]).map(m => m.user_id);
      const { data: profs } = memberIds.length > 0
        ? await supabase.from("profiles")
            .select("id, username, instagram_handle, login_id, total_points, current_streak, max_streak, role, character_emoji, approved_at")
            .in("id", memberIds)
            .neq("role", "admin")
            .order("total_points", { ascending: false })
            .limit(200)
        : { data: [] };

      const subsData = (subs as unknown as SubData[]) ?? [];
      setProfiles((profs as Profile[]) ?? []);
      setSubmissions(subsData);
      setMvpAwards((mvp as MvpData[]) ?? []);

      if (user?.id) {
        const found = (profs as Profile[])?.find(p => p.id === user.id) ?? null;
        setMe(found);
      }

      const mainSubs = subsData.filter(s => s.mission_id === null);
      // submission_id → week_number 맵 (주차별 완주 체크용, 메인 릴스만)
      const subWeekMap: Record<string, number> = {};
      mainSubs.forEach(s => { if (s.week_number !== null) subWeekMap[s.id] = s.week_number; });

      // 리더보드와 동일 기준: 이번 달 1일 이후 approved 제출물 + 댓글
      const monthStart = new Date();
      monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
      const monthStartIso = monthStart.toISOString();

      const approvedSubIds = subsData
        .filter(s => s.status === "approved" && s.created_at >= monthStartIso)
        .map(s => s.id);
      const approvedSubIdSet = new Set(approvedSubIds);
      const subOwnerMap: Record<string, string> = {};
      subsData.forEach(s => { subOwnerMap[s.id] = s.user_id; });
      const profMap = Object.fromEntries(((profs as Profile[]) ?? []).map(p => [p.id, p]));

      {
        // 리더보드와 완전히 동일: submission_id 필터 없이 전체 댓글 limit 500 가져온 뒤 JS 필터
        const { data: comms } = await supabase
          .from("comments")
          .select("user_id, submission_id, created_at")
          .gte("created_at", monthStartIso)
          .is("parent_comment_id", null)
          .limit(500);
        const counts: Record<string, number> = {};
        const byWeek: Record<string, Record<number, number>> = {};
        ((comms ?? []) as { user_id: string; submission_id: string; created_at: string }[]).forEach(c => {
          if (!approvedSubIdSet.has(c.submission_id)) return;
          if (subOwnerMap[c.submission_id] === c.user_id) return; // 자기 글에 자기 댓글 제외
          const prof = profMap[c.user_id] as Profile | undefined;
          if (!prof) return;
          if (prof.approved_at && c.created_at < prof.approved_at) return;

          counts[c.user_id] = (counts[c.user_id] ?? 0) + 1;
          const week = subWeekMap[c.submission_id];
          if (week !== undefined) {
            if (!byWeek[c.user_id]) byWeek[c.user_id] = {};
            byWeek[c.user_id][week] = (byWeek[c.user_id][week] ?? 0) + 1;
          }
        });
        setFeedbackCounts(counts);
        setFeedbacksByUserByWeek(byWeek);
      }

      setLoading(false);
    };
    load();
  }, [router]);

  const totalWeeks = useMemo(() => {
    const weeks = submissions
      .filter(s => s.mission_id === null && s.week_number !== null)
      .map(s => s.week_number as number);
    return weeks.length > 0 ? Math.max(...weeks) : 4;
  }, [submissions]);

  const mainWeeksByUser = useMemo(() => {
    const map: Record<string, Record<number, number>> = {};
    for (const s of submissions) {
      if (s.status === "rejected") continue;
      if (s.mission_id !== null) continue;
      if (s.week_number === null) continue;
      if (!map[s.user_id]) map[s.user_id] = {};
      const wn = s.week_number;
      map[s.user_id][wn] = (map[s.user_id][wn] ?? 0) + 1;
    }
    return map;
  }, [submissions]);

  const allClearUsers = useMemo(() => {
    const weeks = Array.from({ length: totalWeeks }, (_, i) => i + 1);
    return profiles.filter(p => {
      // 1. 모든 주차에 릴스 2회 이상 업로드
      const weekCounts = mainWeeksByUser[p.id] ?? {};
      if (!weeks.every(w => (weekCounts[w] ?? 0) >= 2)) return false;
      // 2. 모든 주차에 피드백 10개 이상
      const fbByWeek = feedbacksByUserByWeek[p.id] ?? {};
      return weeks.every(w => (fbByWeek[w] ?? 0) >= 10);
    });
  }, [profiles, mainWeeksByUser, totalWeeks, feedbacksByUserByWeek]);

  const mvpCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of mvpAwards) {
      map[m.user_id] = (map[m.user_id] ?? 0) + 1;
    }
    return map;
  }, [mvpAwards]);

  const totalReelSubs = useMemo(() =>
    submissions.filter(s => s.status !== "rejected" && s.mission_id === null).length,
  [submissions]);

  const totalFeedbacks = useMemo(() =>
    Object.values(feedbackCounts).reduce((a, b) => a + b, 0),
  [feedbackCounts]);

  const topFeedbacker = useMemo(() => {
    const entries = Object.entries(feedbackCounts).sort((a, b) => b[1] - a[1]);
    if (!entries.length) return null;
    const [uid, count] = entries[0];
    const prof = profiles.find(p => p.id === uid);
    return prof ? { ...prof, count } : null;
  }, [feedbackCounts, profiles]);

  const myRank = useMemo(() =>
    me ? profiles.findIndex(p => p.id === me.id) + 1 : null,
  [me, profiles]);

  const top3 = profiles.slice(0, 3);

  if (loading) {
    return (
      <div className="app-layout">
        <div className="app-body">
          <Sidebar onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} activePage="result" />
          <main className="main-content">
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {[80, 160, 300, 400].map((h, i) => (
                <div key={i} className="card" style={{ height: `${h}px`, background: "var(--md-surface-2)" }} />
              ))}
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (!noData && challenge && !challenge.show_result && !isAdmin) {
    return (
      <div className="app-layout">
        <div className="app-body">
          <Sidebar onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} activePage="result" />
          <main className="main-content" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div className="card" style={{ textAlign: "center", padding: "40px 32px" }}>
              <i className="ti ti-lock" style={{ fontSize: "32px", color: "var(--md-outline)", display: "block", marginBottom: "12px" }} />
              <div style={{ fontSize: "16px", fontWeight: 700, color: "var(--md-on-surface)", marginBottom: 8 }}>결과 준비 중이에요</div>
              <p style={{ fontSize: "13px", color: "var(--md-on-surface-variant)" }}>챌린지가 종료되면 최종 결과가 공개됩니다.</p>
            </div>
          </main>
        </div>
        <CreditModal
          isOpen={creditModalOpen}
          onClose={() => setCreditModalOpen(false)}
          creditCount={creditModalData?.creditCount ?? 0}
          userId={creditModalData?.userId ?? ""}
          mySubmissions={creditModalData?.mySubs ?? []}
          onSuccess={() => setCreditModalOpen(false)}
        />
      </div>
    );
  }

  if (noData || !challenge) {
    return (
      <div className="app-layout">
        <div className="app-body">
          <Sidebar onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} activePage="result" />
          <main className="main-content" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div className="card" style={{ textAlign: "center", padding: "40px 32px" }}>
              <i className="ti ti-trophy-off" style={{ fontSize: "32px", color: "var(--md-outline)", display: "block", marginBottom: "12px" }} />
              <p style={{ fontSize: "14px", color: "var(--md-on-surface-variant)" }}>챌린지 결과 데이터가 없습니다.</p>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="app-layout">
      <div className="app-body">
        <Sidebar onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} activePage="result" />

        <main className="main-content">
          <div className="page-title">챌린지 결과</div>
          <div className="page-subtitle">{challenge.title} · 최종 결과</div>

          {/* [0] 클럽 요약 통계 */}
          <div className="card" style={{ marginBottom: 16 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, textAlign: "center" }}>
              {[
                { label: "참여자", value: profiles.length, suffix: "명" },
                { label: "총 릴스 제출", value: totalReelSubs, suffix: "회" },
                { label: "총 피드백", value: totalFeedbacks, suffix: "개" },
                { label: "챌린지 기간", value: totalWeeks, suffix: "주" },
              ].map(({ label, value, suffix }) => (
                <div key={label}>
                  <div style={{ fontSize: 22, fontWeight: 800, color: "var(--md-primary)" }}>
                    {value}<span style={{ fontSize: 13, fontWeight: 600 }}>{suffix}</span>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--md-outline)", marginTop: 2 }}>{label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* [1] 내 최종 성적 */}
          {me && myRank && (
            <div className="card" style={{ marginBottom: 16, background: "var(--md-primary-container)", border: "1px solid var(--md-primary)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div style={{ fontSize: 28 }}>🎉</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: "var(--md-primary)", marginBottom: 6 }}>
                    {me.username}님의 최종 성적
                  </div>
                  <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "var(--md-on-surface)" }}>#{myRank}위</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "var(--md-on-surface)" }}>{me.total_points}P</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "var(--md-on-surface)" }}>
                      {Object.values(mainWeeksByUser[me.id] ?? {}).filter(c => c >= 2).length}/{totalWeeks}주 달성
                    </span>
                    {mvpCounts[me.id] && (
                      <span style={{ fontSize: 12, fontWeight: 700, color: "var(--md-secondary)" }}>MVP ×{mvpCounts[me.id]}</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* [2] Top 3 포디움 */}
          {top3.length >= 3 && (
            <div className="grid-3" style={{ marginBottom: "16px" }}>
              {[top3[1], top3[0], top3[2]].map((p, displayIdx) => {
                const actualIdx = displayIdx === 0 ? 1 : displayIdx === 1 ? 0 : 2;
                const isFirst = actualIdx === 0;
                const label = actualIdx === 0 ? "👑 1위" : actualIdx === 1 ? "2위" : "3위";
                const avatarSize = isFirst ? 52 : 40;
                return (
                  <div
                    key={p.id}
                    className="card"
                    style={{
                      textAlign: "center",
                      border: isFirst ? "1px solid var(--md-secondary)" : undefined,
                      background: isFirst ? "#FFFDF7" : undefined,
                    }}
                  >
                    <div
                      style={{
                        width: avatarSize, height: avatarSize, borderRadius: "50%",
                        background: isFirst ? "#FAEEDA" : "var(--md-primary-container)",
                        color: isFirst ? "var(--md-secondary)" : "var(--md-primary)",
                        fontSize: isFirst ? "16px" : "13px", fontWeight: 600,
                        display: "flex", alignItems: "center", justifyContent: "center",
                        margin: "0 auto 10px",
                      }}
                    >
                      {initials(p.username)}
                    </div>
                    <div style={{ fontSize: "13px", fontWeight: 500, color: "var(--md-on-surface)", marginBottom: "4px" }}>
                      {p.username}
                    </div>
                    <div style={{ fontSize: "15px", fontWeight: 600, color: isFirst ? "var(--md-secondary)" : "var(--md-primary)", marginBottom: "6px" }}>
                      {p.total_points}P
                    </div>
                    <span className={`badge ${isFirst ? "badge-gold" : "badge-primary"}`}>{label}</span>
                    {mvpCounts[p.id] && (
                      <div style={{ marginTop: "6px" }}>
                        <span className="badge badge-gold">👑 MVP ×{mvpCounts[p.id]}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* [3] 주간미션 모두 클리어 */}
          {allClearUsers.length > 0 && (
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="card-title">
                <div className="card-title-bar" />
                <i className="ti ti-calendar-check" />
                주간미션 완주자
              </div>
              <div style={{ fontSize: 12, color: "var(--md-outline)", marginBottom: 12 }}>
                매주 빠짐없이 콘텐츠를 올린 {allClearUsers.length}명이에요 ✨
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(68px, 1fr))", gap: 12 }}>
                {allClearUsers.map(p => (
                  <Link
                    key={p.id}
                    href={`/profile/${p.login_id}`}
                    style={{ textDecoration: "none" }}
                  >
                    <div style={{
                      display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
                      padding: "10px 4px",
                    }}>
                      <div style={{ position: "relative" }}>
                        <EmojiAvatar
                          emoji={p.character_emoji ?? getDefaultEmoji(p.id)}
                          userId={p.id}
                          size={44}
                        />
                        <div style={{
                          position: "absolute", bottom: -2, right: -2,
                          background: "var(--md-success)", borderRadius: "50%",
                          width: 16, height: 16,
                          display: "flex", alignItems: "center", justifyContent: "center",
                        }}>
                          <i className="ti ti-check" style={{ fontSize: 10, color: "#fff" }} />
                        </div>
                      </div>
                      <div style={{
                        fontSize: 11, fontWeight: 700,
                        color: "var(--md-on-surface)",
                        textAlign: "center",
                        wordBreak: "keep-all",
                        lineHeight: 1.3,
                      }}>
                        {p.username}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* [4] 피드백왕 */}
          {topFeedbacker && (
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="card-title">
                <div className="card-title-bar" />
                <i className="ti ti-message-heart" />
                피드백왕
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8 }}>
                <div style={{
                  width: 40, height: 40, borderRadius: "50%",
                  background: "#FAEEDA", color: "var(--md-secondary)",
                  fontSize: 14, fontWeight: 700,
                  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                }}>
                  {initials(topFeedbacker.username)}
                </div>
                <div style={{ flex: 1 }}>
                  <Link
                    href={`/profile/${topFeedbacker.login_id}`}
                    style={{ fontSize: 14, fontWeight: 700, color: "var(--md-on-surface)", textDecoration: "none" }}
                  >
                    {topFeedbacker.username}
                  </Link>
                  <div style={{ fontSize: 12, color: "var(--md-outline)", marginTop: 2 }}>
                    총 {topFeedbacker.count}개 피드백 작성
                  </div>
                </div>
                <span className="badge badge-gold">💬 피드백왕</span>
              </div>
            </div>
          )}

          {/* [5] 최종 순위 */}
          <div className="card">
            <div className="card-title">
              <div className="card-title-bar" />
              <i className="ti ti-trophy" />
              최종 순위
            </div>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>순위</th>
                  <th>닉네임</th>
                  <th>누적 포인트</th>
                  <th>타이틀</th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((p, idx) => {
                  const isMe = me?.id === p.id;
                  return (
                    <tr key={p.id} style={{ background: isMe ? "var(--md-primary-container)" : undefined }}>
                      <td>
                        <span className={`rank-num${idx === 0 ? " gold" : idx === 1 ? " silver" : ""}`} style={{ width: "auto" }}>
                          {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}
                        </span>
                      </td>
                      <td>
                        <Link
                          href={`/profile/${p.login_id}`}
                          style={{ color: isMe ? "var(--md-primary)" : "var(--md-on-surface)", textDecoration: "none", fontWeight: isMe ? 500 : undefined }}
                        >
                          {p.username}
                        </Link>
                      </td>
                      <td style={{ fontWeight: 500, color: "var(--md-primary)" }}>{p.total_points}P</td>
                      <td><span className="level-badge">Lv.{getLevel(p.total_points)}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </main>
      </div>
      <CreditModal
        isOpen={creditModalOpen}
        onClose={() => setCreditModalOpen(false)}
        creditCount={creditModalData?.creditCount ?? 0}
        userId={creditModalData?.userId ?? ""}
        mySubmissions={creditModalData?.mySubs ?? []}
        onSuccess={() => setCreditModalOpen(false)}
      />
    </div>
  );
}
