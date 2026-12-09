"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/utils/supabase/client";
import { getLevelInfo, timeAgo } from "@/lib/utils";
import type { MySub } from "@/components/CreditModal";
import EmojiAvatar from "@/components/EmojiAvatar";
import { getDefaultEmoji } from "@/lib/emoji";

type Profile = {
  id: string;
  username: string;
  instagram_handle: string;
  login_id: string;
  total_points: number;
  current_streak: number | null;
  role: string | null;
  character_emoji: string | null;
};

type Notification = {
  id: string;
  user_id: string;
  type: string;
  submission_id: string | null;
  comment_id: string | null;
  is_read: boolean;
  created_at: string;
  sender_name: string | null;
  comments: { id: string; content: string; user_id: string } | null;
  submissions: { reel_url: string; week_number: number | null; user_id: string } | null;
};

type CreditOpenData = { creditCount: number; userId: string; mySubs: MySub[] };

const SYSTEM_NOTIF_URLS: Record<string, string> = {
  daily_feedback: "/feed",
  upload_reminder_2left: "/mission",
  upload_reminder_1left: "/mission",
  submission_reminder: "/mission",
  lecture_reminder: "/lectures",
  lecture_access_approved: "/lectures",
  lecture_access_rejected: "/lectures",
};

type Props = {
  activePage?: "dashboard" | "mission" | "leaderboard" | "profile" | "feed" | "consulting" | "admin_consulting" | "result" | "lectures";
  onOpenCreditModal?: (data: CreditOpenData) => void;
};

export default function Sidebar({ activePage, onOpenCreditModal }: Props) {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [creditCount, setCreditCount] = useState(0);
  const [unfedCount, setUnfedCount] = useState(0);
  const [myRank, setMyRank] = useState<number | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotif, setShowNotif] = useState(false);
  const [mySubs, setMySubs] = useState<MySub[]>([]);
  const [challenges, setChallenges] = useState<{ id: string; title: string; cohort: string | null }[]>([]);
  const [currentChallengeId, setCurrentChallengeId] = useState<string>("");
  const [switchingChallenge, setSwitchingChallenge] = useState(false);
  const [challengeEnded, setChallengeEnded] = useState(false);

  useEffect(() => {
    const load = async () => {
      const { data: sd } = await supabase.auth.getSession();
      if (!sd.session) return;
      const uid = sd.session.user.id;

      const { data } = await supabase
        .from("profiles")
        .select("id, username, instagram_handle, login_id, total_points, current_streak, role, character_emoji, credit_count, applied_challenge_id")
        .eq("id", uid)
        .single();

      if (!data) return;
      const prof = data as Profile & { credit_count?: number };
      setProfile(prof as Profile);
      setCreditCount(prof.credit_count ?? 0);

      // applied_challenge_id 기준, 없으면 최신 챌린지
      const appliedChalId = (data as any).applied_challenge_id ?? null;
      const { data: chalData } = appliedChalId
        ? await supabase.from("challenges").select("show_result").eq("id", appliedChalId).single()
        : await supabase.from("challenges").select("show_result").order("end_date", { ascending: false }).limit(1).maybeSingle();
      if (chalData) {
        setChallengeEnded(!!(chalData as { show_result: boolean }).show_result);
      }

      try {
        const lastVisit = (() => {
          try { return parseInt(localStorage.getItem("lastFeedVisit") ?? "0", 10); } catch { return 0; }
        })();
        const lastVisitIso = lastVisit ? new Date(lastVisit).toISOString() : null;

        const [{ data: newSubs }, { data: mySubsRaw }] = await Promise.all([
          (() => {
            let q = supabase.from("submissions").select("id, user_id").is("mission_id", null).eq("status", "approved").neq("user_id", uid);
            if (appliedChalId) q = q.eq("challenge_id", appliedChalId);
            if (lastVisitIso) q = q.gt("created_at", lastVisitIso);
            return q;
          })(),
          supabase.from("submissions")
            .select("id, title, week_number, reel_url")
            .eq("user_id", uid)
            .eq("status", "approved")
            .is("mission_id", null)
            .order("created_at", { ascending: false }),
        ]);
        setUnfedCount(((newSubs as { id: string; user_id: string }[]) ?? []).length);
        setMySubs((mySubsRaw as { id: string; title: string | null; week_number: number | null; reel_url: string }[]) ?? []);
      } catch { /* optional */ }

      if ((data as any).role === "admin") {
        const { data: chals } = await supabase
          .from("challenges")
          .select("id, title, cohort")
          .order("created_at", { ascending: false });
        setChallenges((chals as { id: string; title: string; cohort: string | null }[]) ?? []);
        setCurrentChallengeId((data as any).applied_challenge_id ?? "");
      }


      let rankQuery = supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .gt("total_points", prof.total_points)
        .neq("role", "admin")
        .eq("approval_status", "approved");
      if (appliedChalId) rankQuery = rankQuery.eq("applied_challenge_id", appliedChalId);
      const { count } = await rankQuery;
      setMyRank((count ?? 0) + 1);

      try {
        const { data: notifs } = await supabase
          .from("notifications")
          .select("id, user_id, type, submission_id, comment_id, is_read, created_at, sender_name")
          .eq("user_id", uid)
          .eq("is_read", false)
          .order("created_at", { ascending: false })
          .limit(10);
        let filtered = (notifs as Notification[]) ?? [];
        try {
          const raw = localStorage.getItem("readSubIds");
          const readSubs: Record<string, number> = raw ? JSON.parse(raw) : {};
          filtered = filtered.filter(n => !(n.submission_id && readSubs[n.submission_id]));
        } catch { /* ignore */ }
        setNotifications(filtered);
      } catch {
        // notifications 테이블 없으면 무시
      }
    };
    load();
  }, []);

  useEffect(() => {
    if (!profile?.id) return;
    const channel = supabase
      .channel("profile-changes")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${profile.id}` },
        (payload) => {
          setProfile(prev => prev ? { ...prev, ...payload.new } : prev);
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile?.id]);

  useEffect(() => {
    const handler = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from("profiles")
        .select("id, username, instagram_handle, login_id, total_points, current_streak, role, character_emoji, credit_count")
        .eq("id", user.id)
        .single();
      if (data) {
        setProfile(data as Profile);
        setCreditCount((data as Profile & { credit_count?: number }).credit_count ?? 0);
      }
    };
    window.addEventListener("profile-updated", handler);
    return () => window.removeEventListener("profile-updated", handler);
  }, []);

  // 새 제출물 브로드캐스트 구독 — 멤버 피드 배지 업데이트
  useEffect(() => {
    if (!profile?.id) return;
    const appliedChalId = (profile as any).applied_challenge_id ?? null;
    if (!appliedChalId) return;

    const channel = supabase
      .channel(`challenge-feed-${appliedChalId}`)
      .on("broadcast", { event: "new_submission" }, (payload) => {
        if (payload.payload?.user_id === profile.id) return;
        setUnfedCount(c => c + 1);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile?.id]);

  // Realtime 알림 구독 — profile.id 확보 후에만 시작
  useEffect(() => {
    if (!profile?.id) return;

    const channel = supabase
      .channel(`notif-inserts-${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${profile.id}`,
        },
        (payload) => {
          const incoming = payload.new as Notification;

          // localStorage에 이미 읽음 처리된 submission이면 무시
          try {
            const raw = localStorage.getItem("readSubIds");
            const readSubs: Record<string, number> = raw ? JSON.parse(raw) : {};
            if (incoming.submission_id && readSubs[incoming.submission_id]) return;
          } catch { /* ignore */ }

          setNotifications(prev => {
            // 중복 방지: 이미 같은 id가 있으면 skip
            if (prev.some(n => n.id === incoming.id)) return prev;
            // 최신 10개 유지
            return [incoming, ...prev].slice(0, 10);
          });
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [profile?.id]);

  useEffect(() => {
    const handler = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: notifs } = await supabase
        .from("notifications")
        .select("id, user_id, type, submission_id, comment_id, is_read, created_at, sender_name")
        .eq("user_id", user.id)
        .eq("is_read", false)
        .order("created_at", { ascending: false })
        .limit(10);
      let filtered = (notifs as Notification[]) ?? [];
      try {
        const raw = localStorage.getItem("readSubIds");
        const readSubs: Record<string, number> = raw ? JSON.parse(raw) : {};
        filtered = filtered.filter(n => !(n.submission_id && readSubs[n.submission_id]));
      } catch { /* ignore */ }
      setNotifications(filtered);
    };
    window.addEventListener("refresh-notifications", handler);
    return () => window.removeEventListener("refresh-notifications", handler);
  }, []);

  const markSubReadLocally = (submissionId: string) => {
    try {
      const raw = localStorage.getItem("readSubIds");
      const data: Record<string, number> = raw ? JSON.parse(raw) : {};
      data[submissionId] = Date.now();
      // 30일 지난 항목 정리
      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const cleaned = Object.fromEntries(Object.entries(data).filter(([, ts]) => ts > cutoff));
      localStorage.setItem("readSubIds", JSON.stringify(cleaned));
    } catch { /* ignore */ }
  };

  const handleClickNotif = async (n: Notification) => {
    if (n.type === "new_consulting") {
      if (!n.is_read) {
        await supabase.from("notifications").update({ is_read: true }).eq("id", n.id);
        setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, is_read: true } : x));
      }
      setShowNotif(false);
      window.location.href = "/admin/consulting";
    } else if (SYSTEM_NOTIF_URLS[n.type]) {
      if (!n.is_read) {
        await supabase.from("notifications").update({ is_read: true }).eq("id", n.id);
        setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, is_read: true } : x));
      }
      setShowNotif(false);
      window.location.href = SYSTEM_NOTIF_URLS[n.type];
    } else if (n.submission_id) {
      markSubReadLocally(n.submission_id);
      setNotifications(prev => prev.map(x =>
        x.submission_id === n.submission_id ? { ...x, is_read: true } : x
      ));
      setShowNotif(false);
      fetch("/api/notifications/mark-read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submission_id: n.submission_id }),
      });
      window.location.href = `/submissions/${n.submission_id}`;
    } else {
      if (!n.is_read) {
        await supabase.from("notifications").update({ is_read: true }).eq("id", n.id);
        setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, is_read: true } : x));
      }
      setShowNotif(false);
    }
  };

  const handleDeleteNotif = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await supabase.from("notifications").update({ is_read: true }).eq("id", id);
    setNotifications(prev => prev.filter(x => x.id !== id));
  };

  const handleMarkAllRead = async () => {
    if (!profile) return;
    await supabase.from("notifications").update({ is_read: true }).eq("user_id", profile.id);
    setNotifications([]);
    window.dispatchEvent(new Event("notifications-cleared"));
  };

  const levelInfo = profile ? getLevelInfo(profile.total_points) : null;
  const emoji = profile ? (profile.character_emoji ?? getDefaultEmoji(profile.id)) : "🐾";
  const unreadCount = notifications.filter(n => !n.is_read).length;

  return (
    <aside className="sidebar slide-in">
      <div className="sidebar-header" style={{ textAlign: "center" }}>

        {/* Avatar (centered) */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 12, position: "relative", zIndex: 1 }}>
          <div style={{ position: "relative", marginBottom: 10 }}>
            <div style={{
              width: 72, height: 72, borderRadius: "50%",
              background: "rgba(255,255,255,0.2)",
              border: "2.5px solid rgba(255,255,255,0.5)",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 36,
            }}>
              <EmojiAvatar emoji={emoji} userId={profile?.id ?? ""} size={52} />
            </div>
            {levelInfo && (
              <div style={{
                position: "absolute", bottom: -2, right: -2,
                background: "#FFD6F0", color: "#8B3A6A",
                borderRadius: 6, padding: "1px 5px",
                fontSize: 8, fontWeight: 800,
                border: "2px solid #7B6FD4",
              }}>
                Lv.{levelInfo.level}
              </div>
            )}
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, color: "#fff", marginBottom: 3 }}>
            {profile?.username ?? "-"}
          </div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>
            {profile?.instagram_handle ?? "-"}
          </div>
        </div>

        {/* Credit box */}
        <div style={{ position: "relative", zIndex: 1, marginBottom: 8 }}>
          <div style={{
            background: "rgba(255,200,0,0.15)", border: "0.5px solid rgba(255,200,0,0.3)",
            borderRadius: 8, padding: "8px 12px",
            display: "flex", alignItems: "center", gap: 8,
          }}>
            <span style={{ fontSize: 16 }}>🎫</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#fff", lineHeight: 1 }}>{creditCount}개</div>
              <div style={{ fontSize: 9, color: "rgba(255,255,255,0.55)" }}>보유 티켓</div>
            </div>
            <button
              onClick={() => onOpenCreditModal?.({ creditCount, userId: profile?.id ?? "", mySubs })}
              style={{
                fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 6,
                background: "rgba(255,255,255,0.2)", border: "0.5px solid rgba(255,255,255,0.3)",
                color: "#fff", cursor: "pointer",
              }}
            >
              사용하기
            </button>
          </div>
        </div>

        {/* Stat box */}
        <div className="sidebar-stat-box">
          {levelInfo && (
            <>
              <div className="sidebar-exp-row">
                <span className="sidebar-exp-label">{levelInfo.current}P</span>
                <span className="sidebar-exp-value">{levelInfo.required}P</span>
              </div>
              <div className="sidebar-exp-bar">
                <div className="sidebar-exp-fill" style={{ width: `${levelInfo.progress}%` }} />
              </div>
            </>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: levelInfo ? 8 : 0 }}>
            <div style={{ background: "rgba(255,255,255,0.15)", borderRadius: 12, padding: "8px 0", textAlign: "center" }}>
              <div className="sidebar-stat-num">{profile?.total_points ?? 0}</div>
              <div className="sidebar-stat-label">포인트</div>
            </div>
            <div style={{ background: "rgba(255,255,255,0.15)", borderRadius: 12, padding: "8px 0", textAlign: "center" }}>
              <div className="sidebar-stat-num">#{myRank ?? "-"}</div>
              <div className="sidebar-stat-label">랭킹</div>
            </div>
          </div>
        </div>
      </div>

      <nav className="nav-section">
        {challengeEnded && (
          <div style={{
            margin: "0 8px 8px",
            padding: "10px 12px",
            background: "rgba(255,200,0,0.12)",
            border: "0.5px solid rgba(255,200,0,0.35)",
            borderRadius: 10,
          }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,0.9)", marginBottom: 2 }}>
              1기 챌린지가 종료되었어요
            </div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", lineHeight: 1.5 }}>
              피드백은 계속 남길 수 있어요 💬
            </div>
          </div>
        )}
        {(challengeEnded || profile?.role === "admin") && (
          <Link href="/result" className={`nav-item${activePage === "result" ? " active" : ""}`}>
            <i className="ti ti-medal" />
            최종 결과
          </Link>
        )}
        <Link href="/dashboard" className={`nav-item${activePage === "dashboard" ? " active" : ""}`}>
          <i className="ti ti-layout-dashboard" />
          대시보드
        </Link>
        <Link href="/mission" className={`nav-item${activePage === "mission" ? " active" : ""}`}>
          <i className="ti ti-player-play" />
          콘텐츠 인증
        </Link>
        <Link href="/feed" className={`nav-item${activePage === "feed" ? " active" : ""}`}>
          <i className="ti ti-layout-list" />
          멤버 피드
          {unfedCount > 0 && (
            <span style={{
              marginLeft: "auto", background: "#E53935", color: "#fff",
              borderRadius: "10px", padding: "1px 6px", fontSize: "10px", fontWeight: 700,
            }}>
              {unfedCount}
            </span>
          )}
        </Link>
        <Link href="/leaderboard" className={`nav-item${activePage === "leaderboard" ? " active" : ""}`}>
          <i className="ti ti-trophy" />
          리더보드
        </Link>
        <Link href="/lectures" className={`nav-item${activePage === "lectures" ? " active" : ""}`}>
          <i className="ti ti-school" />
          강의 자료실
        </Link>
        <Link href="/consulting" className={`nav-item${activePage === "consulting" ? " active" : ""}`}>
          <i className="ti ti-video" />
          계정 상담신청하기
        </Link>
        <Link
          href={profile?.login_id ? `/profile/${profile.login_id}` : "/profile"}
          className={`nav-item${activePage === "profile" ? " active" : ""}`}
        >
          <i className="ti ti-user" />
          내 프로필
        </Link>
        {profile?.role === "admin" && (
          <>
            <Link href="/admin" className="nav-item">
              <i className="ti ti-settings" />
              관리자
            </Link>
            <Link href="/admin/consulting" className={`nav-item${activePage === "admin_consulting" ? " active" : ""}`}>
              <i className="ti ti-clipboard-list" />
              상담 관리
            </Link>
            {challenges.length > 1 && (
              <div style={{ margin: "4px 8px 0" }}>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", fontWeight: 600, marginBottom: 4, paddingLeft: 4 }}>
                  현재 보는 채널
                </div>
                <select
                  value={currentChallengeId}
                  style={{
                    width: "100%", padding: "6px 10px", borderRadius: 8, fontSize: 12, fontWeight: 600,
                    background: "rgba(255,255,255,0.15)", color: "#fff", border: "1px solid rgba(255,255,255,0.25)",
                    cursor: switchingChallenge ? "wait" : "pointer",
                  }}
                  disabled={switchingChallenge}
                  onChange={async (e) => {
                    const newId = e.target.value;
                    setCurrentChallengeId(newId);
                    setSwitchingChallenge(true);
                    await supabase.from("profiles").update({ applied_challenge_id: newId }).eq("id", profile!.id);
                    setSwitchingChallenge(false);
                    window.location.reload();
                  }}
                >
                  {challenges.map(c => (
                    <option key={c.id} value={c.id} style={{ color: "#1C1B2E" }}>
                      {c.cohort ? `${c.cohort}기 ` : ""}{c.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </>
        )}

        {/* 알림 */}
        <div style={{ margin: "0 8px" }}>
          <div
            className="nav-item"
            style={{ cursor: "pointer", margin: 0, borderRadius: "10px" }}
            onClick={() => setShowNotif(v => !v)}
          >
            <i className="ti ti-bell" />
            알림
            {unreadCount > 0 && (
              <span style={{
                marginLeft: "auto",
                background: "#E53935", color: "#fff",
                borderRadius: "10px", padding: "1px 6px",
                fontSize: "10px", fontWeight: 700,
              }}>
                {unreadCount}
              </span>
            )}
          </div>

          <div style={{
            background: "rgba(0,0,0,0.15)",
            borderRadius: "10px",
            marginTop: showNotif ? "4px" : "0",
            overflow: "hidden",
            maxHeight: showNotif ? "240px" : "0",
            transition: "max-height 0.3s cubic-bezier(0.22,1,0.36,1), margin-top 0.3s ease",
          }}>
            <div style={{ overflowY: "auto", maxHeight: "240px" }}>
              {notifications.length === 0 ? (
                <div style={{ padding: "16px", textAlign: "center", fontSize: "12px", color: "rgba(255,255,255,0.4)" }}>
                  새 알림이 없어요
                </div>
              ) : (
                <>
                  {notifications.map(n => (
                    <div
                      key={n.id}
                      onClick={() => handleClickNotif(n)}
                      style={{
                        padding: "10px 12px",
                        borderBottom: "0.5px solid rgba(255,255,255,0.1)",
                        cursor: n.submission_id ? "pointer" : "default",
                        background: !n.is_read ? "rgba(255,255,255,0.08)" : "transparent",
                        opacity: n.is_read ? 0.45 : 1,
                        transition: "opacity 0.2s ease",
                        display: "flex", alignItems: "flex-start", gap: "8px",
                      }}
                    >
                      <div style={{ flexShrink: 0, marginTop: 1 }}>
                        <EmojiAvatar emoji="" userId={n.user_id} size={22} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: "12px", color: "#fff", lineHeight: 1.4 }}>
                          {n.type === "new_submission"
                            ? `${n.sender_name ?? "누군가"}님이 콘텐츠를 제출했어요`
                            : n.type === "new_comment"
                            ? `${n.sender_name ?? "누군가"}님이 댓글을 달았어요`
                            : n.type === "feedback_request_accepted"
                            ? `${n.sender_name ?? "누군가"}님이 피드백 요청을 수락했어요 🎉`
                            : n.type === "feedback_request_rejected"
                            ? `${n.sender_name ?? "누군가"}님이 피드백 요청을 거절했어요`
                            : n.type === "feedback_request"
                            ? "피드백 요청이 도착했어요"
                            : n.type === "best_feedback"
                            ? `🏆 ${n.sender_name ?? "누군가"}님이 내 피드백을 베스트로 선정했어요!`
                            : n.type === "reply"
                            ? `↩ ${n.sender_name ?? "누군가"}님이 내 피드백에 답글을 달았어요`
                            : n.type === "like"
                            ? `❤️ ${n.sender_name ?? "누군가"}님이 내 피드백을 좋아해요`
                            : n.type === "new_consulting"
                            ? `📋 ${n.sender_name ?? "누군가"}님이 계정 상담을 신청했어요`
                            : n.type === "submission_approved"
                            ? "🎉 제출한 콘텐츠가 승인되었어요! 포인트가 적립됐어요"
                            : n.type === "submission_rejected"
                            ? "😢 제출한 콘텐츠가 반려됐어요, 사유를 확인해주세요"
                            : n.type === "daily_feedback"
                            ? "📣 멤버들에게 피드백을 남겨보세요!"
                            : n.type === "upload_reminder_2left"
                            ? "⏰ 주 2회 업로드가 남았습니다, 콘텐츠를 업로드해보세요!"
                            : n.type === "upload_reminder_1left"
                            ? "⏰ 주 1회 업로드가 남았습니다, 콘텐츠를 업로드해보세요!"
                            : n.type === "submission_reminder"
                            ? "📌 이번 주 서브미션을 아직 제출하지 않았어요, 잊지 말고 인증해주세요!"
                            : n.type === "lecture_reminder"
                            ? "📚 강의 10분전입니다"
                            : n.type === "lecture_access_approved"
                            ? "🎉 강의 시청이 승인됐어요!"
                            : n.type === "lecture_access_rejected"
                            ? "😢 강의 신청이 거절됐어요"
                            : `${n.sender_name ?? "누군가"}님이 콘텐츠에 피드백을 남겼어요`}
                        </div>
                        <div style={{ fontSize: "10px", color: "rgba(255,255,255,0.45)", marginTop: "3px" }}>
                          {timeAgo(n.created_at)}
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                        {!n.is_read && (
                          <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#fff" }} />
                        )}
                        <button
                          onClick={(e) => handleDeleteNotif(e, n.id)}
                          style={{ background: "none", border: "none", cursor: "pointer", color: "rgba(255,255,255,0.4)", fontSize: 14, padding: "0 2px", lineHeight: 1 }}
                        >×</button>
                      </div>
                    </div>
                  ))}
                  <div style={{ padding: "8px", textAlign: "center" }}>
                    <button
                      onClick={handleMarkAllRead}
                      style={{ fontSize: "11px", color: "rgba(255,255,255,0.5)", background: "none", border: "none", cursor: "pointer" }}
                    >
                      모두 지우기
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </nav>

      <div style={{ padding: "12px 16px", borderTop: "0.5px solid rgba(255,255,255,0.12)" }}>
        <button
          className="btn-ghost"
          style={{ width: "100%", color: "rgba(255,255,255,0.5)", borderColor: "rgba(255,255,255,0.2)" }}
          onClick={async () => {
            sessionStorage.removeItem("reel_view_ended_season");
            await supabase.auth.signOut();
            router.push("/login");
          }}
        >
          <i className="ti ti-logout" />
          로그아웃
        </button>
      </div>
    </aside>
  );
}
