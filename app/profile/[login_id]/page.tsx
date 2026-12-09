"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import { supabase } from "@/utils/supabase/client";
import { getLevelInfo, getCurrentWeek, parseDbDate } from "@/lib/utils";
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
  current_streak: number | null;
  max_streak: number | null;
  created_at: string | null;
  character_emoji: string | null;
};

type SubmissionWithMission = {
  id: string;
  mission_id: string | null;
  week_number: number | null;
  points_earned: number | null;
  reel_url: string;
  comment: string | null;
  created_at: string;
  status: string | null;
  missions: {
    title: string;
    mission_type: string;
    week_number: number;
    points: number;
  } | null;
};

type Challenge = {
  id: string;
  start_date: string;
};

type Mission = {
  id: string;
  title: string;
  mission_type: "weekly" | "sub";
  week_number: number;
  is_active: boolean;
  points: number;
};

type MvpAward = {
  id: string;
  week_number: number;
  reason: string | null;
  created_at: string;
};

const FIXED_WEEKS = [1, 2, 3, 4];

export default function ProfilePage() {
  const { login_id } = useParams<{ login_id: string }>();
  const router = useRouter();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionWithMission[]>([]);
  const [mvpAwards, setMvpAwards] = useState<MvpAward[]>([]);
  const [feedbackByWeek, setFeedbackByWeek] = useState<Record<number, number>>({});

  const [isMe, setIsMe] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditModalData, setCreditModalData] = useState<CreditOpenData | null>(null);
  const [subTab, setSubTab] = useState<"all" | "main" | "sub">("all");
  const [creditLogs, setCreditLogs] = useState<{ id: string; delta: number; reason: string; meta: Record<string, string> | null; created_at: string }[]>([]);
  const [feedbackRequests, setFeedbackRequests] = useState<Record<string, string>>({}); // submission_id → status

  // Settings state
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);

  const [editingHandle, setEditingHandle] = useState(false);
  const [newHandle, setNewHandle] = useState("");
  const [handleError, setHandleError] = useState<string | null>(null);

  const [editingPw, setEditingPw] = useState(false);
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const [editingEmoji, setEditingEmoji] = useState(false);
  const [selectedEmoji, setSelectedEmoji] = useState<string | null>(null);
  const [emojiMsg, setEmojiMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const [deletingSubId, setDeletingSubId] = useState<string | null>(null);

  const handleDeleteSubmission = async (subId: string) => {
    if (!window.confirm("제출물을 삭제할까요? 되돌릴 수 없어요.")) return;
    setDeletingSubId(subId);
    const res = await fetch("/api/submissions/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ submission_id: subId }),
    });
    if (!res.ok) {
      showToast("삭제에 실패했습니다. 다시 시도해주세요.", "err");
      setDeletingSubId(null);
      return;
    }
    setSubmissions(prev => prev.filter(s => s.id !== subId));
    setDeletingSubId(null);
  };

  // 내 프로필일 때 아바타 이미지 미리 로드
  useEffect(() => {
    if (!isMe) return;
    AVATAR_EMOJIS.forEach(num => {
      const img = new window.Image();
      img.src = `/profile/animal_${num}.png`;
    });
  }, [isMe]);

  const showToast = (msg: string, type: "ok" | "err" = "ok") => {
    setToast({ msg, err: type === "err" });
    setTimeout(() => setToast(null), 2000);
  };

  const AVATAR_EMOJIS = Array.from({ length: 25 }, (_, i) => String(i + 1).padStart(3, '0'));

  useEffect(() => {
    if (!login_id) return;
    const load = async () => {
      const cleanId = decodeURIComponent(login_id);
      const { data: rows } = await supabase
        .from("profiles")
        .select("id, username, instagram_handle, total_points, current_streak, max_streak, created_at, character_emoji, login_id")
        .eq("login_id", cleanId)
        .limit(1);
      const prof = rows?.[0] ?? null;

      if (!prof) { setNotFound(true); setLoading(false); return; }
      setProfile(prof as Profile);

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }

      const { data: meProf } = await supabase.from("profiles").select("role").eq("id", user.id).single();
      const isAdmin = (meProf as { role: string } | null)?.role === "admin";
      const isOwner = user.id === prof.id;

      if (!isOwner && !isAdmin) { router.replace("/dashboard"); return; }

      if (isOwner) { setIsMe(true); setMyUserId(user.id); }
      if (isAdmin) setIsAdmin(true);

      const { data: profFull } = await supabase.from("profiles").select("applied_challenge_id").eq("id", prof.id).single();
      const appliedChalId = (profFull as { applied_challenge_id: string | null } | null)?.applied_challenge_id ?? null;

      const [{ data: ms }, { data: subs }, { data: mvp }, { data: chal }, { data: cmtsRaw }, { data: logsRaw }, { data: fbReqsRaw }] = await Promise.all([
        appliedChalId
          ? supabase.from("missions").select("id, title, mission_type, week_number, is_active, points").eq("challenge_id", appliedChalId).order("week_number").order("id").limit(50)
          : Promise.resolve({ data: [] }),
        appliedChalId
          ? supabase.from("submissions").select("id, mission_id, week_number, points_earned, reel_url, comment, created_at, status, missions(title, mission_type, week_number, points)").eq("user_id", prof.id).eq("challenge_id", appliedChalId).order("created_at", { ascending: false }).limit(100)
          : supabase.from("submissions").select("id, mission_id, week_number, points_earned, reel_url, comment, created_at, status, missions(title, mission_type, week_number, points)").eq("user_id", prof.id).order("created_at", { ascending: false }).limit(100),
        supabase.from("mvp_awards")
          .select("id, week_number, reason, created_at")
          .eq("user_id", prof.id)
          .order("week_number"),
        appliedChalId
          ? supabase.from("challenges").select("id, start_date").eq("id", appliedChalId).maybeSingle()
          : supabase.from("challenges").select("id, start_date").eq("is_active", true).maybeSingle(),
        supabase.from("comments").select("id, submissions!inner(week_number, challenge_id)").eq("user_id", prof.id).limit(200),
        (isOwner || isAdmin)
          ? supabase.from("credit_logs").select("id, delta, reason, meta, created_at").eq("user_id", prof.id).order("created_at", { ascending: false }).limit(50)
          : Promise.resolve({ data: [] }),
        (isOwner || isAdmin)
          ? supabase.from("feedback_requests").select("submission_id, status").eq("user_id", prof.id)
          : Promise.resolve({ data: [] }),
      ]);

      setMissions((ms as Mission[]) ?? []);
      setSubmissions((subs as unknown as SubmissionWithMission[]) ?? []);
      setMvpAwards((mvp as MvpAward[]) ?? []);
      setChallenge(chal as Challenge | null);

      type CommentWithSub = { id: string; submissions: { week_number: number | null; challenge_id: string | null } | null };
      const byWeek: Record<number, number> = {};
      ((cmtsRaw as unknown as CommentWithSub[]) ?? []).forEach(c => {
        if (appliedChalId && c.submissions?.challenge_id !== appliedChalId) return;
        const wn = c.submissions?.week_number;
        if (wn != null) byWeek[wn] = (byWeek[wn] ?? 0) + 1;
      });
      setFeedbackByWeek(byWeek);
      setCreditLogs((logsRaw as typeof creditLogs) ?? []);
      const fbMap: Record<string, string> = {};
      ((fbReqsRaw as { submission_id: string; status: string }[]) ?? []).forEach(r => { fbMap[r.submission_id] = r.status; });
      setFeedbackRequests(fbMap);


      setLoading(false);
    };
    load();
  }, [login_id]);

  const weekData = useMemo(() => {
    const currentWeek = challenge ? getCurrentWeek(challenge.start_date) : 0;
    return FIXED_WEEKS.map(wn => {
      const mainCount = submissions.filter(s => s.mission_id === null && s.week_number === wn && s.status === "approved").length;
      const feedbackCount = feedbackByWeek[wn] ?? 0;
      const isMvp = mvpAwards.some(a => a.week_number === wn);
      const isCurrent = wn === currentWeek;
      const isFuture = wn > currentWeek;
      return { wn, mainCount, feedbackCount, isMvp, isCurrent, isFuture };
    });
  }, [submissions, mvpAwards, challenge, feedbackByWeek]);

  const filteredSubs = useMemo(() => {
    if (subTab === "main") return submissions.filter(s => s.mission_id === null);
    if (subTab === "sub") return submissions.filter(s => s.mission_id !== null);
    return submissions;
  }, [submissions, subTab]);

  const totalApproved = submissions.filter(s => s.status !== "rejected").length;

  const handleSaveName = async () => {
    if (!newName.trim() || !myUserId) return;
    setNameError(null);
    const trimmed = newName.trim();
    const { error } = await supabase.from("profiles").update({ username: trimmed }).eq("id", myUserId);
    if (error) { setNameError(error.message); return; }
    setProfile(prev => prev ? { ...prev, username: trimmed } : prev);
    setEditingName(false);
    setNewName("");
    window.dispatchEvent(new Event("profile-updated"));
    showToast("닉네임이 변경되었습니다 ✓");
  };

  const handleSaveEmoji = async () => {
    if (!selectedEmoji || !myUserId) return;
    const { error } = await supabase.from("profiles").update({ character_emoji: selectedEmoji }).eq("id", myUserId);
    if (error) { showToast("저장에 실패했습니다.", "err"); return; }
    setProfile(prev => prev ? { ...prev, character_emoji: selectedEmoji } : prev);
    setEditingEmoji(false);
    setSelectedEmoji(null);
    window.dispatchEvent(new Event("profile-updated"));
    showToast("아바타가 변경되었습니다 ✓");
  };

  const handleSaveHandle = async () => {
    const raw = newHandle.trim();
    const trimmed = raw.startsWith("@") ? raw : `@${raw}`;
    if (!raw || !myUserId || !profile) return;
    setHandleError(null);
    if (trimmed === profile.instagram_handle) {
      setEditingHandle(false);
      return;
    }
    const { error } = await supabase.from("profiles").update({ instagram_handle: trimmed }).eq("id", myUserId);
    if (error) { setHandleError(error.message); return; }
    setProfile(prev => prev ? { ...prev, instagram_handle: trimmed } : prev);
    setEditingHandle(false);
    setNewHandle("");
    window.dispatchEvent(new Event("profile-updated"));
    showToast("인스타 계정명이 변경되었습니다 ✓");
  };

  const handleSavePw = async () => {
    setPwError(null);
    if (newPw.length < 6) { setPwError("비밀번호는 6자 이상이어야 합니다."); return; }
    if (newPw !== confirmPw) { setPwError("비밀번호가 일치하지 않습니다."); return; }
    const { error } = await supabase.auth.updateUser({ password: newPw });
    if (error) { setPwError(error.message); return; }
    setEditingPw(false);
    setNewPw("");
    setConfirmPw("");
    showToast("비밀번호가 변경되었습니다 ✓");
  };

  if (loading) {
    return (
      <div className="app-layout">
        <div className="app-body">
          <Sidebar activePage="profile" onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />
          <main className="main-content">
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {[120, 200, 300].map((h, i) => (
                <div key={i} className="card" style={{ height: `${h}px`, background: "var(--md-surface-2)" }} />
              ))}
            </div>
          </main>
        </div>
        <MobileTabBar activePage="profile" />
      </div>
    );
  }

  if (notFound || !profile) {
    return (
      <div className="app-layout">
        <div className="app-body">
          <Sidebar activePage="profile" onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />
          <main className="main-content profile-main" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div className="card" style={{ textAlign: "center", padding: "40px 32px" }}>
              <i className="ti ti-user-off" style={{ fontSize: "32px", color: "var(--md-outline)", display: "block", marginBottom: "12px" }} />
              <p style={{ fontSize: "14px", color: "var(--md-on-surface-variant)" }}>존재하지 않는 사용자입니다.</p>
            </div>
          </main>
        </div>
        <MobileTabBar activePage="profile" />
      </div>
    );
  }

  const levelInfo = getLevelInfo(profile.total_points);

  const statusBadge = (status: string | null) => {
    if (status === "approved") return <span className="badge badge-success">승인</span>;
    if (status === "rejected") return <span className="badge badge-error">거절</span>;
    return <span className="badge badge-warning">대기</span>;
  };

  const settingRowStyle: React.CSSProperties = {
    display: "flex", alignItems: "center", gap: "12px",
    padding: "12px 0", borderBottom: "1px solid var(--md-outline-variant)",
  };
  const settingLabelStyle: React.CSSProperties = {
    fontSize: "13px", color: "var(--md-on-surface-variant)", width: "72px", flexShrink: 0,
  };
  const settingValueStyle: React.CSSProperties = {
    fontSize: "13px", color: "var(--md-on-surface)", flex: 1,
  };

  return (
    <div className="app-layout">
      <div className="app-body">

        <Sidebar activePage="profile" onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />

        <main className="main-content profile-main">

          {/* [2] Profile header */}
          <div className="card profile-card-top" style={{ padding: 0 }}>
            <div className="profile-header">
              <div style={{ display: "flex", alignItems: "flex-end", gap: 14, marginBottom: 16, position: "relative", zIndex: 1 }}>
                <div className="profile-avatar-wrap">
                  <div className="profile-avatar"><EmojiAvatar emoji={profile.character_emoji ?? ""} userId={profile.id} size={52} /></div>
                  <div className="profile-level-badge">Lv.{levelInfo.level}</div>
                </div>
                <div style={{ flex: 1 }}>
                  <div className="profile-name">{profile.username}</div>
                  <a
                    href={`https://instagram.com/${profile.instagram_handle.replace(/^@/, "")}`}
                    target="_blank"
                    rel="noreferrer"
                    className="profile-handle"
                    style={{ textDecoration: "none" }}
                  >
                    {profile.instagram_handle}
                  </a>
                  <div style={{ marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    {mvpAwards.length > 0 && (
                      <span className="badge badge-gold">👑 MVP ×{mvpAwards.length}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="profile-exp-box" style={{ position: "relative", zIndex: 1 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                  <span style={{ fontSize: 9, color: "rgba(255,255,255,0.8)" }}>
                    {levelInfo.current}/{levelInfo.required}P
                  </span>
                  <span style={{ fontSize: 10, color: "#fff", fontWeight: 700 }}>
                    → Lv.{levelInfo.level < 7 ? levelInfo.level + 1 : levelInfo.level}
                  </span>
                </div>
                <div style={{ height: 5, background: "rgba(255,255,255,0.15)", borderRadius: 3, overflow: "hidden" }}>
                  <div style={{
                    height: "100%", width: `${levelInfo.progress}%`,
                    background: "linear-gradient(90deg,rgba(255,255,255,0.9),rgba(255,255,255,0.6))",
                    borderRadius: 3, transition: "width 0.8s cubic-bezier(0.22,1,0.36,1)",
                  }} />
                </div>
              </div>
            </div>

            <div className="profile-stat-grid">
              <div className="profile-stat">
                <div className="profile-stat-num">{profile.total_points}</div>
                <div className="profile-stat-label">누적 포인트</div>
              </div>
              <div className="profile-stat">
                <div className="profile-stat-num">{totalApproved}</div>
                <div className="profile-stat-label">총 제출 수</div>
              </div>
            </div>
          </div>

          {/* [2] Weekly record */}
          <div className="card">
            <div className="card-title">
              <div className="card-title-bar" />
              <i className="ti ti-calendar" />
              주차별 기록
            </div>
            <div className="week-grid">
              {weekData.map(({ wn, mainCount, feedbackCount, isMvp, isCurrent, isFuture }) => {
                const isDone = mainCount >= 2;
                const cellClass = isDone
                  ? "week-cell week-cell-done"
                  : isCurrent
                  ? "week-cell week-cell-current"
                  : isFuture
                  ? "week-cell week-cell-future"
                  : "week-cell";
                return (
                  <div key={wn} className={cellClass}>
                    <div className="week-cell-label">{wn}주차</div>
                    {!isFuture ? (
                      <>
                        <div className="week-cell-main">메인 {mainCount}개</div>
                        <div className="week-cell-sub">피드백 {feedbackCount}개</div>
                      </>
                    ) : (
                      <div className="week-cell-sub">-</div>
                    )}
                    {isMvp && (
                      <span className="badge badge-gold" style={{ fontSize: "8px", padding: "1px 5px", marginTop: 2 }}>MVP</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* [3] Submission history */}
          <div className="card">
            <div className="card-title">
              <div className="card-title-bar" />
              <i className="ti ti-list" />
              제출 내역
            </div>
            <div className="tab-bar">
              {(["all", "main"] as const).map(t => (
                <div
                  key={t}
                  className={`tab-item${subTab === t ? " active" : ""}`}
                  onClick={() => setSubTab(t)}
                >
                  {t === "all" ? "전체" : "메인"}
                </div>
              ))}
              {(isMe || isAdmin) && (
                <div
                  className={`tab-item${subTab === "sub" ? " active" : ""}`}
                  onClick={() => setSubTab("sub")}
                >
                  서브
                </div>
              )}
            </div>

            {filteredSubs.length === 0 ? (
              <p style={{ fontSize: "13px", color: "var(--md-outline)", padding: "8px 0" }}>제출 내역이 없습니다.</p>
            ) : (
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>주차</th>
                    <th>미션</th>
                    <th>포인트</th>
                    <th>상태</th>
                    <th>제출일</th>
                    <th>링크</th>
                    {isMe && <th />}
                  </tr>
                </thead>
                <tbody>
                  {filteredSubs.map(s => {
                    const isMain = s.mission_id === null;
                    const displayWeek = isMain
                      ? (s.week_number != null ? `${s.week_number}주차` : challenge ? `${getCurrentWeek(challenge.start_date)}주차` : "-")
                      : (s.missions?.week_number != null ? `${s.missions.week_number}주차` : "-");
                    const displayTitle = isMain ? "메인 미션" : (s.missions?.title ?? "-");
                    const displayPts = isMain
                      ? `${(s.points_earned && s.points_earned > 0) ? s.points_earned : 60}P`
                      : (s.missions?.points != null ? `${s.missions.points}P` : "-");
                    const canClick = isMe || isAdmin;
                    return (
                      <tr
                        key={s.id}
                        style={{ cursor: canClick ? "pointer" : "default" }}
                        onClick={() => canClick && router.push(`/submissions/${s.id}`)}
                      >
                        <td>{displayWeek}</td>
                        <td>{displayTitle}</td>
                        <td>{displayPts}</td>
                        <td>{statusBadge(s.status)}</td>
                        <td style={{ color: "var(--md-outline)" }}>
                          {parseDbDate(s.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
                        </td>
                        <td>
                          {(isMain || isMe || isAdmin) && (
                            <a
                              href={s.reel_url}
                              target="_blank"
                              rel="noreferrer"
                              style={{ color: "var(--md-primary)", fontSize: "12px", textDecoration: "none", display: "flex", alignItems: "center", gap: "4px" }}
                            >
                              <i className="ti ti-player-play" style={{ fontSize: "12px" }} />
                              보기
                            </a>
                          )}
                        </td>
                        {isMe && (
                          <td onClick={e => e.stopPropagation()}>
                            <button
                              onClick={() => handleDeleteSubmission(s.id)}
                              disabled={deletingSubId === s.id}
                              style={{ background: "none", border: "none", cursor: "pointer", color: "var(--md-error)", fontSize: 16, padding: "2px 4px", opacity: deletingSubId === s.id ? 0.4 : 1 }}
                            >
                              <i className="ti ti-trash" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* [4] 크레딧 내역 (본인 또는 어드민) */}
          {(isMe || isAdmin) && (
            <div className="card">
              <div className="card-title">
                <div className="card-title-bar" />
                <i className="ti ti-ticket" />
                타미 피드백 티켓 내역
              </div>
              {creditLogs.length === 0 ? (
                <p style={{ fontSize: 13, color: "var(--md-outline)", padding: "8px 0" }}>타미 피드백 티켓 내역이 없어요.</p>
              ) : (
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>일시</th>
                    <th>내용</th>
                    <th>변동</th>
                    <th>링크</th>
                  </tr>
                </thead>
                <tbody>
                  {creditLogs.map(log => {
                    const reasonLabel: Record<string, string> = {
                      feedback_reward: "타미 피드백 티켓 획득 (피드백 보상)",
                      tami: "타미 피드백 신청",
                      tami_rejected_refund: "타미 피드백 신청 (거절 반환)",
                      boost: "피드 부스트 신청",
                      consulting: "계정 상담 신청",
                      admin_reset: "어드민 초기화",
                      admin_manual_grant: "어드민 지급",
                    };
                    return (
                      <tr key={log.id}>
                        <td style={{ fontSize: 12, color: "var(--md-outline)", whiteSpace: "nowrap" }}>
                          {parseDbDate(log.created_at).toLocaleDateString("ko-KR", { month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" })}
                        </td>
                        <td style={{ fontSize: 13 }}>
                          {reasonLabel[log.reason] ?? log.reason}
                          {(log.reason === "tami" || log.reason === "tami_rejected_refund") && log.meta?.submission_id && (() => {
                            const status = feedbackRequests[log.meta.submission_id];
                            if (!status) return null;
                            const badge = status === "accepted"
                              ? { label: "완료", color: "var(--md-success)", bg: "var(--md-success-container)" }
                              : status === "rejected"
                              ? { label: "거절", color: "var(--md-error)", bg: "#FEECEC" }
                              : { label: "대기중", color: "var(--md-outline)", bg: "var(--md-surface-2)" };
                            return <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: badge.color, background: badge.bg, borderRadius: 20, padding: "2px 7px" }}>{badge.label}</span>;
                          })()}
                        </td>
                        <td style={{ fontSize: 13, fontWeight: 700, color: log.delta > 0 ? "var(--md-success)" : log.delta < 0 ? "var(--md-error)" : "var(--md-outline)", whiteSpace: "nowrap" }}>
                          {log.delta > 0 ? `+${log.delta}` : log.delta === 0 ? "초기화" : log.delta}
                        </td>
                        <td style={{ fontSize: 12 }}>
                          {log.meta?.submission_id && (
                            <a href={`/submissions/${log.meta.submission_id}`} style={{ color: "var(--md-primary)" }}>게시물 보기</a>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              )}
            </div>
          )}

          {/* [5] Settings (내 프로필에서만) */}
          {isMe && (
            <div className="card">
              <div className="card-title">
                <div className="card-title-bar" />
                <i className="ti ti-settings" />
                설정
              </div>


              {/* 닉네임 */}
              <div style={settingRowStyle}>
                <span style={settingLabelStyle}>닉네임</span>
                {editingName ? (
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
                    <input
                      className="form-input"
                      style={{ margin: 0 }}
                      value={newName}
                      onChange={e => setNewName(e.target.value)}
                      placeholder={profile.username}
                      autoFocus
                    />
                    {nameError && <p style={{ fontSize: "12px", color: "var(--md-error)", margin: 0 }}>{nameError}</p>}
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button className="btn-primary" style={{ fontSize: "12px", padding: "5px 14px" }} onClick={handleSaveName}>저장</button>
                      <button className="btn-ghost" style={{ fontSize: "12px", padding: "5px 14px" }} onClick={() => { setEditingName(false); setNewName(""); setNameError(null); }}>취소</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <span style={settingValueStyle}>{profile.username}</span>
                    <button style={{ background: "var(--md-primary-container)", color: "var(--md-primary)", border: "0.5px solid var(--md-outline-variant)", borderRadius: "var(--md-shape-xs)", padding: "4px 12px", fontSize: "12px", cursor: "pointer" }} onClick={() => { setEditingName(true); setNewName(profile.username); }}>수정</button>
                  </>
                )}
              </div>

              {/* 인스타 계정명 */}
              <div style={settingRowStyle}>
                <span style={settingLabelStyle}>인스타 계정</span>
                {editingHandle ? (
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
                    <input
                      className="form-input"
                      style={{ margin: 0 }}
                      value={newHandle}
                      onChange={e => setNewHandle(e.target.value)}
                      placeholder="@ 제외"
                      autoFocus
                    />
                    {handleError && <p style={{ fontSize: "12px", color: "var(--md-error)", margin: 0 }}>{handleError}</p>}
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button className="btn-primary" style={{ fontSize: "12px", padding: "5px 14px" }} onClick={handleSaveHandle}>저장</button>
                      <button className="btn-ghost" style={{ fontSize: "12px", padding: "5px 14px" }} onClick={() => { setEditingHandle(false); setNewHandle(""); setHandleError(null); }}>취소</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <span style={settingValueStyle}>@{profile.instagram_handle.replace(/^@/, "")}</span>
                    <button style={{ background: "var(--md-primary-container)", color: "var(--md-primary)", border: "0.5px solid var(--md-outline-variant)", borderRadius: "var(--md-shape-xs)", padding: "4px 12px", fontSize: "12px", cursor: "pointer" }} onClick={() => { setEditingHandle(true); setNewHandle(profile.instagram_handle.replace(/^@/, "")); }}>수정</button>
                  </>
                )}
              </div>

              {/* 아바타 */}
              <div style={{ ...settingRowStyle, flexWrap: "wrap" }}>
                <span style={settingLabelStyle}>아바타</span>
                <div style={{ flex: 1, display: "flex", alignItems: "center", gap: "10px" }}>
                  <EmojiAvatar emoji={profile.character_emoji ?? ""} userId={profile.id} size={36} />
                  {!editingEmoji && (
                    <button
                      style={{ background: "var(--md-primary-container)", color: "var(--md-primary)", border: "0.5px solid var(--md-outline-variant)", borderRadius: "var(--md-shape-xs)", padding: "4px 12px", fontSize: "12px", cursor: "pointer" }}
                      onClick={() => { setEditingEmoji(true); setSelectedEmoji(profile.character_emoji ?? '001'); }}
                    >변경</button>
                  )}
                </div>
                {editingEmoji && (
                  <div style={{ width: "100%", borderTop: "0.5px solid var(--md-outline-variant)", paddingTop: 12, marginTop: 12 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8 }}>
                      {AVATAR_EMOJIS.map(num => (
                        <img
                          key={num}
                          src={`/profile/animal_${num}.png`}
                          alt={num}
                          width={40}
                          height={40}
                          onClick={() => setSelectedEmoji(num)}
                          style={{
                            borderRadius: "50%",
                            objectFit: "cover",
                            cursor: "pointer",
                            border: `2px solid ${selectedEmoji === num ? "#534AB7" : "transparent"}`,
                          }}
                        />
                      ))}
                    </div>
                    <div style={{ display: "flex", gap: "8px", marginTop: 12 }}>
                      <button className="btn-primary" style={{ fontSize: "12px", padding: "5px 14px" }} onClick={handleSaveEmoji}>저장</button>
                      <button className="btn-ghost" style={{ fontSize: "12px", padding: "5px 14px" }} onClick={() => { setEditingEmoji(false); setSelectedEmoji(null); }}>취소</button>
                    </div>
                  </div>
                )}
              </div>

              {/* 비밀번호 */}
              <div style={{ ...settingRowStyle, borderBottom: "none" }}>
                <span style={settingLabelStyle}>비밀번호</span>
                {editingPw ? (
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div style={{ position: "relative" }}>
                      <input
                        className="form-input"
                        style={{ margin: 0, paddingRight: 40 }}
                        type={showNewPw ? "text" : "password"}
                        placeholder="새 비밀번호 (6자 이상)"
                        value={newPw}
                        onChange={e => setNewPw(e.target.value)}
                        autoFocus
                      />
                      <button type="button" onClick={() => setShowNewPw(p => !p)} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--md-outline)", padding: 4, display: "flex" }}>
                        {showNewPw
                          ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                          : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                        }
                      </button>
                    </div>
                    <div style={{ position: "relative" }}>
                      <input
                        className="form-input"
                        style={{ margin: 0, paddingRight: 40 }}
                        type={showConfirmPw ? "text" : "password"}
                        placeholder="비밀번호 확인"
                        value={confirmPw}
                        onChange={e => setConfirmPw(e.target.value)}
                      />
                      <button type="button" onClick={() => setShowConfirmPw(p => !p)} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--md-outline)", padding: 4, display: "flex" }}>
                        {showConfirmPw
                          ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                          : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                        }
                      </button>
                    </div>
                    {pwError && <p style={{ fontSize: "12px", color: "var(--md-error)", margin: 0 }}>{pwError}</p>}
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button className="btn-primary" style={{ fontSize: "12px", padding: "5px 14px" }} onClick={handleSavePw}>저장</button>
                      <button className="btn-ghost" style={{ fontSize: "12px", padding: "5px 14px" }} onClick={() => { setEditingPw(false); setNewPw(""); setConfirmPw(""); setPwError(null); }}>취소</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <span style={settingValueStyle}>••••••••</span>
                    <button style={{ background: "var(--md-primary-container)", color: "var(--md-primary)", border: "0.5px solid var(--md-outline-variant)", borderRadius: "var(--md-shape-xs)", padding: "4px 12px", fontSize: "12px", cursor: "pointer" }} onClick={() => setEditingPw(true)}>변경</button>
                  </>
                )}
              </div>
            </div>
          )}

        </main>
      </div>
      {toast && (
        <div className={`toast${toast.err ? " toast-err" : ""}`} style={{ bottom: 80 }}>
          {toast.msg}
        </div>
      )}
      <MobileTabBar activePage="profile" username={isMe ? (profile as any).login_id : undefined} />
      <CreditModal
        isOpen={creditModalOpen}
        onClose={() => setCreditModalOpen(false)}
        creditCount={creditModalData?.creditCount ?? 0}
        userId={creditModalData?.userId ?? ""}
        mySubmissions={creditModalData?.mySubs ?? []}
        onSuccess={() => setCreditModalOpen(false)}
        showToast={showToast}
      />
    </div>
  );
}
