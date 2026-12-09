"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import MobileTabBar from "@/components/MobileTabBar";
import EmojiAvatar from "@/components/EmojiAvatar";
import { supabase } from "@/utils/supabase/client";
import { timeAgo, parseDbDate } from "@/lib/utils";

type Post = {
  id: string;
  user_id: string;
  instagram_id: string | null;
  q1: string;
  q2: string;
  q3: string;
  q4: string;
  status: string | null;
  created_at: string;
  profiles: { username: string; character_emoji: string | null; instagram_handle: string | null } | null;
};

const STATUS_OPTIONS = [
  { value: "pending",   label: "대기중",  bg: "#FFEBEE", color: "#E53935" },
  { value: "confirmed", label: "일정확정", bg: "#E3F2FD", color: "#1565C0" },
  { value: "done",      label: "완료",    bg: "#E8F5E9", color: "#2E7D32" },
];

export default function AdminConsultingPage() {
  const router = useRouter();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [loginId, setLoginId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "confirmed" | "done">("pending");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      const { data: me } = await supabase.from("profiles").select("role, login_id").eq("id", user.id).single();
      if ((me as { role: string | null } | null)?.role !== "admin") { router.replace("/dashboard"); return; }
      setLoginId((me as { login_id: string } | null)?.login_id ?? null);

      const { data: rawPosts } = await supabase
        .from("consulting_posts")
        .select("id, user_id, instagram_id, q1, q2, q3, q4, status, created_at, profiles!consulting_posts_user_id_fkey(username, character_emoji, instagram_handle)")
        .order("created_at", { ascending: false });

      setPosts((rawPosts ?? []) as unknown as Post[]);
      setLoading(false);
    };
    load();
  }, [router]);

  const handleStatusChange = async (postId: string, newStatus: string) => {
    setUpdatingId(postId);
    await supabase.from("consulting_posts").update({ status: newStatus }).eq("id", postId);
    setPosts(prev => prev.map(p => p.id === postId ? { ...p, status: newStatus } : p));
    setUpdatingId(null);
  };

  const filtered = posts.filter(p =>
    filter === "all" ? true : (p.status ?? "pending") === filter
  );
  const pendingCount = posts.filter(p => !p.status || p.status === "pending").length;

  const getStatusInfo = (status: string | null) =>
    STATUS_OPTIONS.find(s => s.value === (status ?? "pending")) ?? STATUS_OPTIONS[0];

  if (loading) return (
    <div className="app-layout">
      <div className="app-body">
        <Sidebar activePage="admin_consulting" />
        <div className="main-content" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div className="spinner" />
        </div>
      </div>
      <MobileTabBar handle={undefined} />
    </div>
  );

  return (
    <div className="app-layout">
      <div className="app-body">
        <Sidebar activePage="admin_consulting" />
        <div className="main-content">
          <div className="page-header">
            <div>
              <h1 className="page-title">줌 상담 신청</h1>
              <p className="page-subtitle">
                대기중 <strong style={{ color: pendingCount > 0 ? "#E53935" : "var(--md-primary)" }}>{pendingCount}건</strong>
                {" · "}전체 {posts.length}건
              </p>
            </div>
          </div>

          {/* 필터 */}
          <div style={{ display: "flex", background: "#F4F3FF", borderRadius: 10, padding: 3, marginBottom: 16 }}>
            {(["pending", "confirmed", "done", "all"] as const).map(f => (
              <button key={f} onClick={() => setFilter(f)} style={{
                flex: 1, padding: "6px 4px", borderRadius: 8, fontSize: 11, fontWeight: 600,
                border: "none", cursor: "pointer", fontFamily: "inherit",
                background: filter === f ? "#534AB7" : "transparent",
                color: filter === f ? "#fff" : "#6B6990",
              }}>
                {f === "pending" ? `대기중 (${pendingCount})` : f === "confirmed" ? "일정확정" : f === "done" ? "완료" : "전체"}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="card" style={{ textAlign: "center", padding: "32px 16px", color: "var(--md-outline)" }}>
              해당 항목이 없어요
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {filtered.map(post => {
                const status = getStatusInfo(post.status);
                const isExpanded = expandedId === post.id;
                return (
                  <div key={post.id} className="card" style={{ padding: "14px 16px" }}>
                    {/* 헤더 */}
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}
                      onClick={() => setExpandedId(isExpanded ? null : post.id)}
                    >
                      <EmojiAvatar emoji={post.profiles?.character_emoji ?? ""} userId={post.user_id} size={36} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
                          <span style={{ fontSize: 13, fontWeight: 700 }}>{post.profiles?.username ?? "알 수 없음"}</span>
                          {post.profiles?.instagram_handle && (
                            <span style={{ fontSize: 11, color: "var(--md-outline)" }}>@{post.profiles.instagram_handle}</span>
                          )}
                          <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 20, background: status.bg, color: status.color, marginLeft: "auto" }}>
                            {status.label}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: "var(--md-outline)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {post.q3}
                        </div>
                      </div>
                      <i className={`ti ti-chevron-${isExpanded ? "up" : "down"}`} style={{ fontSize: 14, color: "var(--md-outline)", flexShrink: 0 }} />
                    </div>

                    {/* 펼쳐진 내용 */}
                    {isExpanded && (
                      <div style={{ marginTop: 14, paddingTop: 14, borderTop: "0.5px solid var(--md-outline-variant)" }}>
                        <div style={{ fontSize: 11, color: "var(--md-outline)", marginBottom: 12 }}>
                          신청일: {parseDbDate(post.created_at).toLocaleDateString("ko-KR", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Seoul" })}
                          {" · "}{timeAgo(post.created_at)}
                        </div>
                        {[post.instagram_id, post.q1, post.q2, post.q3, post.q4].map((q, i) => (
                          <div key={i} style={{ marginBottom: 12 }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--md-primary)", marginBottom: 4 }}>
                              Q{i + 1}. {["인스타그램 아이디", "운영 기간", "운영 목적", "현재 고민", "벤치마킹 계정"][i]}
                            </div>
                            <div style={{ fontSize: 13, color: "var(--md-on-surface)", lineHeight: 1.6, background: "var(--md-surface-1)", borderRadius: 8, padding: "8px 12px" }}>
                              {q || "—"}
                            </div>
                          </div>
                        ))}

                        {/* 상태 변경 */}
                        <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                          {STATUS_OPTIONS.map(s => (
                            <button
                              key={s.value}
                              onClick={() => handleStatusChange(post.id, s.value)}
                              disabled={updatingId === post.id || post.status === s.value}
                              style={{
                                flex: 1, padding: "8px 4px", borderRadius: 8, fontSize: 12, fontWeight: 700,
                                border: `1.5px solid ${post.status === s.value ? s.color : "var(--md-outline-variant)"}`,
                                background: post.status === s.value ? s.bg : "var(--md-surface)",
                                color: post.status === s.value ? s.color : "var(--md-outline)",
                                cursor: (updatingId === post.id || post.status === s.value) ? "default" : "pointer",
                                fontFamily: "inherit",
                              }}
                            >
                              {s.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <MobileTabBar handle={loginId ?? undefined} />
    </div>
  );
}
