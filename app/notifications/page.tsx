"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/utils/supabase/client";
import MobileTabBar from "@/components/MobileTabBar";
import { timeAgo } from "@/lib/utils";

type Notification = {
  id: string;
  user_id: string;
  type: string;
  submission_id: string | null;
  is_read: boolean;
  created_at: string;
  sender_name: string | null;
};

const SYSTEM_NOTIF_URLS: Record<string, string> = {
  daily_feedback: "/feed",
  upload_reminder_2left: "/mission",
  upload_reminder_1left: "/mission",
  submission_reminder: "/mission",
  lecture_reminder: "/lectures",
  lecture_access_approved: "/lectures",
  lecture_access_rejected: "/lectures",
};

function notifIcon(type: string): { emoji: string; bg: string } {
  switch (type) {
    case "best_feedback":             return { emoji: "🏆", bg: "#FFF3CD" };
    case "feedback_request_accepted": return { emoji: "✅", bg: "#D4EDDA" };
    case "feedback_request_rejected": return { emoji: "❌", bg: "#F8D7DA" };
    case "feedback_request":          return { emoji: "📨", bg: "#E8F4FF" };
    case "new_submission":            return { emoji: "🎬", bg: "#E8F4FF" };
    case "reply":                     return { emoji: "↩️", bg: "#EEEDFE" };
    case "like":                      return { emoji: "❤️", bg: "#FDE8ED" };
    case "new_consulting":            return { emoji: "📋", bg: "#E8F4FF" };
    case "submission_approved":       return { emoji: "🎉", bg: "#D4EDDA" };
    case "submission_rejected":       return { emoji: "😢", bg: "#F8D7DA" };
    case "daily_feedback":            return { emoji: "📣", bg: "#E8F4FF" };
    case "upload_reminder_2left":     return { emoji: "⏰", bg: "#FFF3CD" };
    case "upload_reminder_1left":     return { emoji: "⏰", bg: "#FFF3CD" };
    case "submission_reminder":       return { emoji: "📌", bg: "#FFF3CD" };
    case "lecture_reminder":          return { emoji: "📚", bg: "#E8F4FF" };
    case "lecture_access_approved":   return { emoji: "🎉", bg: "#D4EDDA" };
    case "lecture_access_rejected":   return { emoji: "😢", bg: "#F8D7DA" };
    default:                          return { emoji: "💬", bg: "#EEEDFE" };
  }
}

function notifMessage(n: Notification): string {
  const name = n.sender_name ?? "누군가";
  switch (n.type) {
    case "best_feedback":    return `🏆 ${name}님이 내 피드백을 베스트로 선정했어요!`;
    case "new_comment":      return `${name}님이 댓글을 달았어요`;
    case "feedback_request": return "피드백 요청이 도착했어요";
    case "feedback_request_accepted": return `${name}님이 피드백 요청을 수락했어요 🎉`;
    case "feedback_request_rejected": return `${name}님이 피드백 요청을 거절했어요`;
    case "new_submission":   return `${name}님이 콘텐츠를 제출했어요`;
    case "reply":            return `↩ ${name}님이 내 피드백에 답글을 달았어요`;
    case "like":             return `❤️ ${name}님이 내 피드백을 좋아해요`;
    case "new_consulting":   return `📋 ${name}님이 계정 상담을 신청했어요`;
    case "submission_approved": return "🎉 제출한 콘텐츠가 승인되었어요! 포인트가 적립됐어요";
    case "submission_rejected": return "😢 제출한 콘텐츠가 반려됐어요, 사유를 확인해주세요";
    case "daily_feedback":   return "📣 멤버들에게 피드백을 남겨보세요!";
    case "upload_reminder_2left": return "⏰ 주 2회 업로드가 남았습니다, 콘텐츠를 업로드해보세요!";
    case "upload_reminder_1left": return "⏰ 주 1회 업로드가 남았습니다, 콘텐츠를 업로드해보세요!";
    case "submission_reminder": return "📌 이번 주 서브미션을 아직 제출하지 않았어요, 잊지 말고 인증해주세요!";
    case "lecture_reminder": return "📚 강의 10분전입니다";
    case "lecture_access_approved": return "🎉 강의 시청이 승인됐어요!";
    case "lecture_access_rejected": return "😢 강의 신청이 거절됐어요";
    default:                 return `${name}님이 내 콘텐츠에 피드백을 남겼어요`;
  }
}

export default function NotificationsPage() {
  const router = useRouter();
  const [notifs, setNotifs] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [handle, setHandle] = useState<string | undefined>(undefined);

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      setUserId(user.id);

      const { data: profile } = await supabase
        .from("profiles")
        .select("login_id")
        .eq("id", user.id)
        .single();
      setHandle((profile as { login_id: string } | null)?.login_id);

      const { data } = await supabase
        .from("notifications")
        .select("id, user_id, type, submission_id, is_read, created_at, sender_name")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);
      setNotifs((data as Notification[]) ?? []);
      setLoading(false);

      // DB 읽음 처리 (배지 초기화) — 로컬 state는 유지해서 클릭 시 스타일 구분
      await supabase.from("notifications").update({ is_read: true }).eq("user_id", user.id).eq("is_read", false);
      window.dispatchEvent(new Event("notifications-cleared"));
    };
    load();
  }, [router]);

  // 실시간 새 알림 구독
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`notif-page-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        (payload) => {
          const n = payload.new as Notification;
          setNotifs(prev => prev.some(x => x.id === n.id) ? prev : [n, ...prev]);
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [userId]);

  const handleClick = (n: Notification) => {
    setNotifs(prev => prev.map(x => x.id === n.id ? { ...x, is_read: true } : x));
    if (n.submission_id) {
      window.location.href = `/submissions/${n.submission_id}`;
    } else if (SYSTEM_NOTIF_URLS[n.type]) {
      window.location.href = SYSTEM_NOTIF_URLS[n.type];
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await supabase.from("notifications").delete().eq("id", id);
    setNotifs(prev => prev.filter(x => x.id !== id));
  };

  const handleDeleteAll = async () => {
    if (!userId) return;
    await supabase.from("notifications").delete().eq("user_id", userId);
    setNotifs([]);
  };

  const unread = notifs.filter(n => !n.is_read).length;

  return (
    <div className="app-layout">
      <div className="app-body" style={{ flexDirection: "column" }}>
        {/* 헤더 */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "16px 16px 12px",
          borderBottom: "0.5px solid var(--md-outline-variant)",
          background: "#fff",
          position: "sticky", top: 0, zIndex: 10,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              onClick={() => router.back()}
              style={{ background: "none", border: "none", cursor: "pointer", padding: 4, color: "#534AB7", fontSize: 22, display: "flex", alignItems: "center" }}
            >
              <i className="ti ti-arrow-left" />
            </button>
            <span style={{ fontSize: 16, fontWeight: 800, color: "#1C1B2E" }}>
              알림
              {unread > 0 && (
                <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 700, background: "#E53935", color: "#fff", borderRadius: 10, padding: "1px 7px" }}>
                  {unread}
                </span>
              )}
            </span>
          </div>
          {notifs.length > 0 && (
            <button
              onClick={handleDeleteAll}
              style={{ fontSize: 12, color: "#9E9BBE", background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}
            >
              전체 삭제
            </button>
          )}
        </div>

        {/* 목록 */}
        <div style={{ flex: 1, overflowY: "auto", paddingBottom: 90 }}>
          {loading ? (
            <div style={{ padding: 40, textAlign: "center", color: "#9E9BBE", fontSize: 13 }}>불러오는 중...</div>
          ) : notifs.length === 0 ? (
            <div style={{ padding: 60, textAlign: "center" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>🔔</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#1C1B2E", marginBottom: 6 }}>알림이 없어요</div>
              <div style={{ fontSize: 12, color: "#9E9BBE" }}>피드백을 받으면 여기서 확인할 수 있어요</div>
            </div>
          ) : (
            notifs.map(n => (
              <div
                key={n.id}
                onClick={() => handleClick(n)}
                style={{
                  display: "flex", alignItems: "flex-start", gap: 12,
                  padding: "14px 16px",
                  borderBottom: "0.5px solid var(--md-outline-variant)",
                  background: !n.is_read ? "#F5F4FF" : "#fff",
                  cursor: (n.submission_id || SYSTEM_NOTIF_URLS[n.type]) ? "pointer" : "default",
                  opacity: n.is_read ? 0.45 : 1,
                  transition: "background 0.15s, opacity 0.2s",
                }}
              >
                <div style={{ position: "relative", flexShrink: 0, marginTop: 2 }}>
                  <div style={{
                    width: 42, height: 42, borderRadius: "50%",
                    background: notifIcon(n.type).bg,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 20,
                  }}>
                    {notifIcon(n.type).emoji}
                  </div>
                  {!n.is_read && (
                    <div style={{
                      position: "absolute", top: 0, right: 0,
                      width: 10, height: 10, borderRadius: "50%",
                      background: "#534AB7", border: "2px solid #fff",
                    }} />
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: n.is_read ? 500 : 700, color: "#1C1B2E", lineHeight: 1.45, marginBottom: 4 }}>
                    {notifMessage(n)}
                  </div>
                  <div style={{ fontSize: 11, color: "#9E9BBE" }}>{timeAgo(n.created_at)}</div>
                </div>
                <button
                  onClick={(e) => handleDelete(e, n.id)}
                  style={{ background: "none", border: "none", cursor: "pointer", color: "#C8C6D8", fontSize: 18, padding: "0 2px", flexShrink: 0, lineHeight: 1 }}
                >
                  ×
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      <MobileTabBar handle={handle} />
    </div>
  );
}
