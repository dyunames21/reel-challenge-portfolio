"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Sidebar from "@/components/Sidebar";
import { supabase } from "@/utils/supabase/client";
import { getLevel, parseDbDate } from "@/lib/utils";
import { fetchTopLevelComments } from "@/lib/comments";
import MobileTabBar from "@/components/MobileTabBar";
import CreditModal, { type MySub } from "@/components/CreditModal";
import EmojiAvatar from "@/components/EmojiAvatar";

type CreditOpenData = { creditCount: number; userId: string; mySubs: MySub[] };

type Profile = {
  id: string;
  username: string;
  instagram_handle: string;
  login_id: string;
  total_points: number;
  character_emoji: string | null;
};

type WeekSub = {
  user_id: string;
  created_at: string;
};

function initials(name: string): string {
  return name.slice(0, 2).toUpperCase();
}

export default function LeaderboardPage() {
  const [rows, setRows] = useState<Profile[]>([]);
  const [me, setMe] = useState<Profile | null>(null);
  const [weekSubs, setWeekSubs] = useState<WeekSub[]>([]);
  const [challenge, setChallenge] = useState<{ id: string; title: string } | null>(null);
  const [feedbackRanking, setFeedbackRanking] = useState<{ user_id: string; username: string; character_emoji: string | null; instagram_handle: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"points" | "cert" | "feedback">("points");
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditModalData, setCreditModalData] = useState<CreditOpenData | null>(null);

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const monthStart = new Date();
      monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);

      const [{ data: myProfile }] = await Promise.all([
        supabase.from("profiles")
          .select("id, username, instagram_handle, login_id, total_points, character_emoji, applied_challenge_id")
          .eq("id", user.id).single(),
      ]);
      const appliedId = (myProfile as any)?.applied_challenge_id ?? null;
      type ChalRow = { id: string; title: string; start_date: string; end_date: string };
      let chal: ChalRow | null = null;
      if (appliedId) {
        const { data: chalData } = await supabase.from("challenges").select("id, title, start_date, end_date").eq("id", appliedId).single();
        chal = chalData as ChalRow | null;
      }

      const chalData = chal;

      const [{ data: memberRows }, { data: profileRows }, { data: subs }, { data: fbSubsRaw }] = await Promise.all([
        chalData
          ? supabase.from("challenge_members").select("user_id").eq("challenge_id", chalData.id).limit(200)
          : Promise.resolve({ data: [] }),
        supabase.from("profiles")
          .select("id, username, instagram_handle, login_id, total_points, character_emoji, approved_at")
          .eq("role", "member").eq("approval_status", "approved")
          .order("total_points", { ascending: false }).limit(100),
        // 전 기수 승인 제출물을 500개만 가져오면 잘리므로, 기수가 있으면 그 기수로 좁힌다
        chalData
          ? supabase.from("submissions").select("user_id, created_at, challenge_id").eq("status", "approved").eq("challenge_id", chalData.id).limit(2000)
          : supabase.from("submissions").select("user_id, created_at, challenge_id").eq("status", "approved").limit(2000),
        // 피드백 집계 대상 제출물: 기수가 있으면 그 기수 전체(예전엔 "이번 달"만 봐서 기수가 달을 넘기면 틀어졌다)
        chalData
          ? supabase.from("submissions").select("id").eq("status", "approved").eq("challenge_id", chalData.id).limit(2000)
          : supabase.from("submissions").select("id").eq("status", "approved").is("mission_id", null).gte("created_at", monthStart.toISOString()).limit(2000),
      ]);

      const fbSubIds = ((fbSubsRaw as { id: string }[]) ?? []).map(s => s.id);
      const fbComments = await fetchTopLevelComments(
        supabase,
        fbSubIds,
        chalData
          ? { from: parseDbDate(chalData.start_date).toISOString(), to: parseDbDate(chalData.end_date).toISOString() }
          : { from: monthStart.toISOString() }
      );

      setMe((myProfile as Profile) ?? null);

      const memberIdSet = new Set((memberRows as { user_id: string }[] ?? []).map(m => m.user_id));
      const allProfiles = ((profileRows as Profile[]) ?? []).filter(p => p.instagram_handle !== (process.env.NEXT_PUBLIC_EXCLUDED_HANDLE ?? "") && p.username !== (process.env.NEXT_PUBLIC_EXCLUDED_USERNAME ?? ""));
      const approvedRows = chalData && memberIdSet.size > 0
        ? allProfiles.filter(p => memberIdSet.has(p.id))
        : allProfiles;
      setRows(approvedRows);
      setWeekSubs(chalData
        ? ((subs as (WeekSub & { challenge_id: string })[]) ?? []).filter(s => s.challenge_id === chalData.id)
        : (subs as WeekSub[]) ?? []
      );
      setChallenge(chalData);

      type RawFbComment = { id: string; user_id: string; submission_id: string; created_at: string };
      const countMap: Record<string, number> = {};
      const profMap = Object.fromEntries(approvedRows.map(p => [p.id, p]));
      const validSubIds = new Set<string>(fbSubIds);
      const rawFbList: RawFbComment[] = fbComments;
      rawFbList.forEach(c => {
        if (!validSubIds.has(c.submission_id)) return;
        const prof = profMap[c.user_id] as (typeof approvedRows[number] & { approved_at?: string | null }) | undefined;
        if (!prof) return;
        if (prof.approved_at && c.created_at < prof.approved_at) return;
        countMap[c.user_id] = (countMap[c.user_id] ?? 0) + 1;
      });
      const fbRanking = Object.entries(countMap)
        .filter(([id]) => profMap[id])
        .sort((a, b) => b[1] - a[1])
        .map(([id, count]) => ({
          user_id: id,
          username: profMap[id]?.username ?? "-",
          character_emoji: profMap[id]?.character_emoji ?? null,
          instagram_handle: profMap[id]?.instagram_handle ?? "",
          count,
        }));
      setFeedbackRanking(fbRanking);

      setLoading(false);
    };
    load();
  }, []);

  const rankMap = useMemo(() => {
    const map: Record<string, number> = {};
    let currentRank = 1;
    rows.forEach((row, idx) => {
      if (idx > 0 && rows[idx - 1].total_points !== row.total_points) {
        currentRank = idx + 1;
      }
      map[row.id] = currentRank;
    });
    return map;
  }, [rows]);

  const myRank = useMemo(() => {
    if (!me) return null;
    return rankMap[me.id] ?? null;
  }, [me, rankMap]);

  const weekRanking = useMemo(() => {
    const countMap: Record<string, number> = {};
    for (const s of weekSubs) {
      countMap[s.user_id] = (countMap[s.user_id] ?? 0) + 1;
    }
    return rows
      .filter(r => countMap[r.id] != null)
      .map(r => ({ ...r, weekCount: countMap[r.id] }))
      .sort((a, b) => b.weekCount - a.weekCount || b.total_points - a.total_points);
  }, [rows, weekSubs]);

  const displayRows = tab === "points" ? rows : weekRanking;

  const top3 = rows.slice(0, 3);

  const rankNumClass = (rankZeroIdx: number, isMe: boolean) => {
    if (isMe) return "rank-num me";
    if (rankZeroIdx === 0) return "rank-num gold";
    if (rankZeroIdx === 1) return "rank-num silver";
    return "rank-num";
  };

  const podiumLabel = (actualIdx: number) => {
    const rank = rankMap[rows[actualIdx]?.id] ?? actualIdx + 1;
    const tied = rows.filter(r => r.total_points === rows[actualIdx]?.total_points).length > 1;
    if (rank === 1) return tied ? "👑 공동 1위" : "👑 1위";
    if (rank === 2) return tied ? "공동 2위" : "2위";
    return tied ? "공동 3위" : "3위";
  };

  if (loading) {
    return (
      <div className="app-layout">
        <div className="app-body">
          <Sidebar activePage="leaderboard" onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />
          <main className="main-content">
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {[80, 300, 400].map((h, i) => (
                <div key={i} className="card" style={{ height: `${h}px`, background: "var(--md-surface-2)" }} />
              ))}
            </div>
          </main>
        </div>
        <MobileTabBar activePage="leaderboard" />
      </div>
    );
  }

  return (
    <div className="app-layout">
      <div className="app-body">

        <Sidebar activePage="leaderboard" onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />

        {/* ── Main content ── */}
        <main className="main-content">

          <div className="page-header">
            <div className="page-header-inner">
              <div className="page-icon-box page-icon-box-gold">
                <i className="ti ti-trophy" />
              </div>
              <div className="page-title-group">
                <div className="page-title">리더보드</div>
                <div className="page-subtitle">
                  {challenge?.title ?? "챌린지"}
                  <div className="page-subtitle-dot" />
                  {tab === "points" ? "포인트 순위" : tab === "cert" ? "인증 순위" : "피드백 순위"}
                </div>
              </div>
            </div>
          </div>

          {/* [1] Top 3 podium */}
          {tab === "points" && top3.length >= 3 && (
            <div className="podium-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px", marginBottom: "16px" }}>
              {[top3[1], top3[0], top3[2]].map((p, displayIdx) => {
                const actualIdx = displayIdx === 0 ? 1 : displayIdx === 1 ? 0 : 2;
                const isCenter = actualIdx === 0;           // 레이아웃 기준 (가운데 위치)
                const isGold = (rankMap[p.id] ?? actualIdx + 1) === 1; // 스타일 기준 (실제 1위 여부)
                const label = podiumLabel(actualIdx);
                const avatarSize = isCenter ? 48 : 40;
                return (
                  <div
                    key={p.id}
                    className={`card${isGold ? " gold-card" : ""}${isCenter ? " podium-first" : ""}`}
                    style={{ textAlign: "center", padding: "14px 8px" }}
                  >
                    <div
                      className={isGold ? "rank-avatar first" : undefined}
                      style={{
                        width: avatarSize,
                        height: avatarSize,
                        borderRadius: "50%",
                        background: isGold ? "#FAEEDA" : "var(--md-primary-container)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        margin: "0 auto 10px",
                      }}
                    >
                      <EmojiAvatar emoji={p.character_emoji ?? ""} userId={p.id} size={isCenter ? 40 : 32} />
                    </div>
                    <div style={{ fontSize: "13px", fontWeight: 500, color: "var(--md-on-surface)", marginBottom: "4px" }}>
                      {p.username}
                    </div>
                    <div style={{ fontSize: "14px", fontWeight: 600, color: isGold ? "var(--md-secondary)" : "var(--md-primary)", marginBottom: "8px" }}>
                      {p.total_points}P
                    </div>
                    <span className={`badge podium-badge ${isGold ? "badge-gold" : "badge-primary"}`}>{label}</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* [2] Ranking table */}
          <div className="card">
            <div className="tab-bar">
              <div className={`tab-item${tab === "points" ? " active" : ""}`} onClick={() => setTab("points")}>포인트</div>
              <div className={`tab-item${tab === "cert" ? " active" : ""}`} onClick={() => setTab("cert")}>인증</div>
              <div className={`tab-item${tab === "feedback" ? " active" : ""}`} onClick={() => setTab("feedback")}>피드백</div>
            </div>

            <p style={{ fontSize: 11, color: "var(--md-outline)", textAlign: "center", margin: "0 0 8px" }}>
              📸 닉네임을 누르면 인스타그램 프로필로 이동해요
            </p>

            {tab === "feedback" ? (
              feedbackRanking.length === 0 ? (
                <p style={{ fontSize: "13px", color: "var(--md-outline)", padding: "8px 0" }}>아직 피드백 데이터가 없어요.</p>
              ) : feedbackRanking.map((entry, idx) => {
                const isMe = me?.id === entry.user_id;
                const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : null;
                return (
                  <div
                    key={entry.user_id}
                    className="rank-row"
                    style={{
                      background: isMe ? "var(--md-primary-container)" : undefined,
                      borderRadius: isMe ? "6px" : undefined,
                      padding: isMe ? "6px 8px" : undefined,
                      animation: "slideUp 0.25s ease-out both",
                      animationDelay: `${Math.min(idx * 0.04, 0.4)}s`,
                    }}
                  >
                    <span className={isMe ? "rank-num me" : idx < 3 ? "rank-num gold" : "rank-num"}>
                      {medal ?? `#${idx + 1}`}
                    </span>
                    <div className="rank-avatar"><EmojiAvatar emoji={entry.character_emoji ?? ""} userId={entry.user_id} size={28} /></div>
                    <span
                      className={`rank-name${isMe ? " me" : ""}`}
                      style={{ cursor: entry.instagram_handle ? "pointer" : "default" }}
                      onClick={() => entry.instagram_handle && window.open(`https://instagram.com/${entry.instagram_handle.replace(/^@/, "")}`, "_blank")}
                    >{entry.username}</span>
                    <span style={{ marginLeft: "auto", fontSize: "14px", fontWeight: 800, color: isMe ? "var(--md-primary)" : "var(--md-on-surface-variant)" }}>
                      {entry.count}개
                    </span>
                  </div>
                );
              })
            ) : (
              displayRows.length === 0 ? (
                <p style={{ fontSize: "13px", color: "var(--md-outline)", padding: "8px 0" }}>
                  {tab === "cert" ? "이번 주 인증 데이터가 없습니다." : "순위 데이터가 없습니다."}
                </p>
              ) : displayRows.map((row, idx) => {
                const isMe = me?.id === row.id;
                const rank = tab === "points" ? (rankMap[row.id] ?? idx + 1) : idx + 1;
                const isTied = tab === "points" && displayRows.filter(r => r.total_points === row.total_points).length > 1;
                const medal = rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : null;
                return (
                  <div
                    key={row.id}
                    className="rank-row"
                    style={{
                      background: isMe ? "var(--md-primary-container)" : undefined,
                      borderRadius: isMe ? "6px" : undefined,
                      padding: isMe ? "6px 8px" : undefined,
                      animation: "slideUp 0.25s ease-out both",
                      animationDelay: `${Math.min(idx * 0.04, 0.4)}s`,
                    }}
                  >
                    <span className={rankNumClass(rank - 1, isMe)} style={{ minWidth: isTied ? 44 : undefined, fontSize: isTied ? 10 : undefined }}>
                      {medal ? medal : isTied ? `공동${rank}위` : `#${rank}`}
                    </span>
                    <div className="rank-avatar"><EmojiAvatar emoji={row.character_emoji ?? ""} userId={row.id} size={28} /></div>
                    <span
                      className={`rank-name${isMe ? " me" : ""}`}
                      style={{ cursor: "pointer" }}
                      onClick={() => window.open(`https://instagram.com/${row.instagram_handle.replace(/^@/, "")}`, "_blank")}
                    >
                      {row.username}
                    </span>
                    {tab === "points" && (
                      <span className="level-badge" style={{ marginRight: "4px" }}>Lv.{getLevel(row.total_points)}</span>
                    )}
                    <span className="rank-pts">
                      {tab === "points" ? `${row.total_points}P` : `${(row as typeof weekRanking[number]).weekCount}개`}
                    </span>
                  </div>
                );
              })
            )}
          </div>

        </main>
      </div>
      <MobileTabBar activePage="leaderboard" username={me?.login_id} />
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
