"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/utils/supabase/client";

type Props = {
  handle?: string;
  username?: string;
  activePage?: string;
};

const MAIN_TABS = [
  { label: "홈", href: "/dashboard", icon: "ti-layout-dashboard" },
  { label: "피드", href: "/feed", icon: "ti-layout-list" },
  { label: "인증", href: "/mission", icon: "ti-player-play" },
  { label: "랭킹", href: "/leaderboard", icon: "ti-trophy" },
];

export default function MobileTabBar({ handle, username }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const resolvedHandle = handle ?? username;
  const [unreadCount, setUnreadCount] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let aborted = false;

    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || aborted) return;

      const [{ count }, { data: prof }] = await Promise.all([
        supabase.from("notifications").select("*", { count: "exact", head: true })
          .eq("user_id", user.id).eq("is_read", false),
        supabase.from("profiles").select("role").eq("id", user.id).single(),
      ]);

      if (aborted) return;
      setUnreadCount(count ?? 0);
      setIsAdmin((prof as { role: string } | null)?.role === "admin");

      channel = supabase
        .channel(`fab-notifs-${user.id}-${Date.now()}`)
        .on("postgres_changes", {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        }, () => setUnreadCount(prev => prev + 1))
        .subscribe();
    };

    init();
    return () => {
      aborted = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const handler = () => setUnreadCount(0);
    window.addEventListener("notifications-cleared", handler);
    return () => window.removeEventListener("notifications-cleared", handler);
  }, []);

  // 더보기 시트 내 메뉴 항목
  const moreMenuItems = [
    {
      href: resolvedHandle ? `/profile/${resolvedHandle}` : "/profile",
      icon: "ti-user-circle",
      label: "내 프로필",
      desc: "포인트, 제출 내역",
    },
    {
      href: "/lectures",
      icon: "ti-school",
      label: "강의 자료실",
      desc: "강의 영상 및 PDF 자료",
    },
    {
      href: "/consulting",
      icon: "ti-video",
      label: "계정 피드백 신청",
      desc: "금요일 세션 피드백",
    },
  ];

  const adminItems = [
    { href: "/admin", icon: "ti-settings", label: "관리자", desc: "멤버·제출 관리" },
    { href: "/admin/consulting", icon: "ti-clipboard-list", label: "상담 관리", desc: "피드백 신청 목록" },
  ];

  const moreActive = [
    resolvedHandle ? `/profile/${resolvedHandle}` : "/profile",
    "/lectures",
    "/consulting",
    "/admin",
    "/admin/consulting",
  ].some(h => pathname === h || pathname.startsWith(h + "/"));

  const navigate = (href: string) => {
    setSheetOpen(false);
    router.push(href);
  };

  return (
    <>
      {/* 알림 FAB */}
      <button
        className="notif-fab"
        onClick={() => router.push("/notifications")}
        aria-label="알림"
      >
        <i className="ti ti-bell" style={{ fontSize: 22 }} />
        {unreadCount > 0 && (
          <span className="notif-fab-badge">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {/* 하단 탭바 */}
      <div className="mobile-tabbar">
        {MAIN_TABS.map((tab) => {
          const active = pathname === tab.href || pathname.startsWith(tab.href + "/");
          return (
            <div
              key={tab.label}
              className={`mobile-tab${active ? " active" : ""}`}
              onClick={() => router.push(tab.href)}
            >
              <i className={`ti ${tab.icon}`} />
              <span>{tab.label}</span>
            </div>
          );
        })}

        {/* 더보기 탭 */}
        <div
          className={`mobile-tab${moreActive ? " active" : ""}`}
          onClick={() => setSheetOpen(true)}
        >
          <i className="ti ti-grid-dots" />
          <span>더보기</span>
        </div>
      </div>

      {/* 더보기 바텀 시트 */}
      {sheetOpen && (
        <>
          {/* 백드롭 */}
          <div
            onClick={() => setSheetOpen(false)}
            style={{
              position: "fixed", inset: 0, zIndex: 200,
              background: "rgba(0,0,0,0.4)",
            }}
          />

          {/* 시트 */}
          <div style={{
            position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 201,
            background: "var(--md-surface)",
            borderRadius: "20px 20px 0 0",
            padding: "0 0 calc(env(safe-area-inset-bottom) + 16px)",
            boxShadow: "0 -4px 24px rgba(0,0,0,0.15)",
            animation: "slideUp 0.22s ease",
          }}>
            {/* 핸들 */}
            <div style={{ display: "flex", justifyContent: "center", padding: "12px 0 4px" }}>
              <div style={{ width: 36, height: 4, borderRadius: 2, background: "var(--md-outline-variant)" }} />
            </div>

            <div style={{ padding: "8px 20px 0" }}>
              {/* 일반 메뉴 */}
              <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 12 }}>
                {moreMenuItems.map(item => (
                  <button
                    key={item.href}
                    onClick={() => navigate(item.href)}
                    style={{
                      display: "flex", alignItems: "center", gap: 14,
                      width: "100%", padding: "13px 14px", borderRadius: 14,
                      background: pathname.startsWith(item.href) ? "var(--md-primary-container)" : "transparent",
                      border: "none", cursor: "pointer", textAlign: "left",
                    }}
                  >
                    <div style={{
                      width: 42, height: 42, borderRadius: 12, flexShrink: 0,
                      background: pathname.startsWith(item.href) ? "var(--md-primary)" : "var(--md-surface-2)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      <i className={`ti ${item.icon}`} style={{
                        fontSize: 20,
                        color: pathname.startsWith(item.href) ? "#fff" : "var(--md-on-surface-variant)",
                      }} />
                    </div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--md-on-surface)" }}>{item.label}</div>
                      <div style={{ fontSize: 11, color: "var(--md-outline)", marginTop: 1 }}>{item.desc}</div>
                    </div>
                    <i className="ti ti-chevron-right" style={{ marginLeft: "auto", fontSize: 14, color: "var(--md-outline)" }} />
                  </button>
                ))}
              </div>

              {/* 관리자 메뉴 (admin only) */}
              {isAdmin && (
                <>
                  <div style={{ height: 1, background: "var(--md-outline-variant)", margin: "4px 0 12px" }} />
                  <div style={{ fontSize: 10, fontWeight: 700, color: "var(--md-outline)", letterSpacing: 0.5, marginBottom: 6, paddingLeft: 4 }}>
                    관리자
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
                    {adminItems.map(item => (
                      <button
                        key={item.href}
                        onClick={() => navigate(item.href)}
                        style={{
                          display: "flex", alignItems: "center", gap: 14,
                          width: "100%", padding: "11px 14px", borderRadius: 14,
                          background: "transparent", border: "none", cursor: "pointer", textAlign: "left",
                        }}
                      >
                        <div style={{
                          width: 38, height: 38, borderRadius: 10, flexShrink: 0,
                          background: "var(--md-surface-2)",
                          display: "flex", alignItems: "center", justifyContent: "center",
                        }}>
                          <i className={`ti ${item.icon}`} style={{ fontSize: 18, color: "var(--md-on-surface-variant)" }} />
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--md-on-surface)" }}>{item.label}</div>
                          <div style={{ fontSize: 11, color: "var(--md-outline)", marginTop: 1 }}>{item.desc}</div>
                        </div>
                        <i className="ti ti-chevron-right" style={{ marginLeft: "auto", fontSize: 14, color: "var(--md-outline)" }} />
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      <style>{`
        @keyframes slideUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
      `}</style>
    </>
  );
}
