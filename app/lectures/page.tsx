"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import MobileTabBar from "@/components/MobileTabBar";
import { supabase } from "@/utils/supabase/client";

type Lecture = {
  id: string;
  week_number: number | null;
  title: string;
  description: string | null;
  youtube_url: string | null;
  requires_approval: boolean;
};

type AccessRequest = {
  status: "pending" | "approved" | "rejected";
  rejected_reason: string | null;
};

type Material = {
  id: string;
  title: string;
  description: string | null;
  file_url: string;
};

// 승인제(유료) 강의는 전부 동일한 결제 안내를 노출한다 (강의별 개별 입력 없이 고정)
// 결제 안내 정보는 공개 저장소에 남기지 않도록 환경변수로 주입한다
const PREMIUM_PRICE = Number(process.env.NEXT_PUBLIC_PREMIUM_PRICE ?? 0);
const PREMIUM_BANK = process.env.NEXT_PUBLIC_PREMIUM_BANK ?? "";
const PREMIUM_ACCOUNT_NO = process.env.NEXT_PUBLIC_PREMIUM_ACCOUNT_NO ?? "";
const PREMIUM_HOLDER = process.env.NEXT_PUBLIC_PREMIUM_HOLDER ?? "";

// 2기 강의 자료실 접근 마감: 2026-08-05 00:00 KST 이후 관리자 외 접근 차단
const COHORT2_CHALLENGE_ID = "3f57bb02-1793-45e8-96bf-c6e0c79fd114";
const LECTURE_ACCESS_CUTOFF = new Date("2026-08-05T00:00:00+09:00");

function getYoutubeEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    let videoId: string | null = null;
    if (u.hostname === "youtu.be") {
      videoId = u.pathname.slice(1);
    } else if (u.hostname.includes("youtube.com")) {
      const shortsMatch = u.pathname.match(/^\/shorts\/([^/]+)/);
      const embedMatch = u.pathname.match(/^\/embed\/([^/]+)/);
      if (shortsMatch) videoId = shortsMatch[1];
      else if (embedMatch) videoId = embedMatch[1];
      else videoId = u.searchParams.get("v");
    }
    return videoId ? `https://www.youtube.com/embed/${videoId}` : null;
  } catch {
    return null;
  }
}

export default function LecturesPage() {
  const router = useRouter();
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loginId, setLoginId] = useState<string | undefined>();
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const [myInstagramHandle, setMyInstagramHandle] = useState<string | null>(null);
  const [accessRequests, setAccessRequests] = useState<Record<string, AccessRequest>>({});
  const [depositorNames, setDepositorNames] = useState<Record<string, string>>({});
  const [applying, setApplying] = useState<Record<string, boolean>>({});
  const [applyError, setApplyError] = useState<Record<string, string>>({});
  const [locked, setLocked] = useState(false);

  const loadAccessRequests = async (userId: string) => {
    const { data } = await supabase
      .from("lecture_access_requests")
      .select("lecture_id, status, rejected_reason")
      .eq("user_id", userId);
    const map: Record<string, AccessRequest> = {};
    ((data ?? []) as { lecture_id: string; status: string; rejected_reason: string | null }[]).forEach(r => {
      map[r.lecture_id] = { status: r.status as AccessRequest["status"], rejected_reason: r.rejected_reason };
    });
    setAccessRequests(map);
  };

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      setMyUserId(user.id);

      const { data: prof } = await supabase
        .from("profiles")
        .select("login_id, approval_status, applied_challenge_id, instagram_handle, role")
        .eq("id", user.id)
        .single();

      if ((prof as { approval_status: string } | null)?.approval_status !== "approved") {
        router.replace("/waiting");
        return;
      }
      setLoginId((prof as { login_id: string } | null)?.login_id ?? undefined);
      setMyInstagramHandle((prof as { instagram_handle: string | null } | null)?.instagram_handle ?? null);

      const appliedId = (prof as { applied_challenge_id: string | null } | null)?.applied_challenge_id;
      const { data: challenge } = appliedId
        ? await supabase.from("challenges").select("id").eq("id", appliedId).maybeSingle()
        : await supabase.from("challenges").select("id").eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle();

      if (!challenge) { setLoading(false); return; }

      const isAdmin = (prof as { role: string | null } | null)?.role === "admin";
      if (challenge.id === COHORT2_CHALLENGE_ID && !isAdmin && new Date() >= LECTURE_ACCESS_CUTOFF) {
        setLocked(true);
        setLoading(false);
        return;
      }

      const [{ data: lecs }, { data: mats }] = await Promise.all([
        supabase.from("lectures")
          .select("id, week_number, title, description, youtube_url, requires_approval")
          .eq("challenge_id", challenge.id)
          .eq("is_active", true)
          .order("week_number", { ascending: false }),
        supabase.from("materials")
          .select("id, title, description, file_url")
          .eq("challenge_id", challenge.id)
          .order("created_at", { ascending: false }),
      ]);

      setLectures((lecs ?? []) as Lecture[]);
      setMaterials((mats ?? []) as Material[]);
      await loadAccessRequests(user.id);
      setLoading(false);
    };
    load();
  }, [router]);

  const handleApplyAccess = async (lectureId: string) => {
    if (!myUserId) return;
    const depositorName = (depositorNames[lectureId] ?? "").trim();
    if (!depositorName) {
      setApplyError(p => ({ ...p, [lectureId]: "입금자명을 입력해주세요." }));
      return;
    }
    setApplying(p => ({ ...p, [lectureId]: true }));
    setApplyError(p => ({ ...p, [lectureId]: "" }));

    const { error } = await supabase.from("lecture_access_requests").upsert({
      lecture_id: lectureId,
      user_id: myUserId,
      depositor_name: depositorName,
      instagram_handle: myInstagramHandle,
      status: "pending",
      rejected_reason: null,
    }, { onConflict: "lecture_id,user_id" });

    if (error) {
      setApplyError(p => ({ ...p, [lectureId]: "신청에 실패했어요. 다시 시도해주세요." }));
      setApplying(p => ({ ...p, [lectureId]: false }));
      return;
    }

    setAccessRequests(p => ({ ...p, [lectureId]: { status: "pending", rejected_reason: null } }));
    setApplying(p => ({ ...p, [lectureId]: false }));
  };

  if (loading) return (
    <div className="app-layout">
      <div className="app-body">
        <Sidebar activePage="lectures" />
        <div className="main-content" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div className="spinner" />
        </div>
      </div>
      <MobileTabBar handle={loginId} />
    </div>
  );

  if (locked) return (
    <div className="app-layout">
      <div className="app-body">
        <Sidebar activePage="lectures" />
        <div className="main-content">
          <div className="page-header">
            <h1 className="page-title">강의 자료실</h1>
          </div>
          <div className="card" style={{ textAlign: "center", padding: "40px 24px" }}>
            <i className="ti ti-lock" style={{ fontSize: 40, color: "var(--md-outline)", display: "block", marginBottom: 14 }} />
            <div style={{ fontSize: 15, fontWeight: 700, color: "var(--md-on-surface)", marginBottom: 8 }}>
              강의 자료실 접근이 종료됐어요
            </div>
            <p style={{ fontSize: 13, color: "var(--md-outline)", lineHeight: 1.7 }}>
              2기 챌린지 강의 영상·자료 열람 기간이 끝났어요.<br />
              그동안 함께해주셔서 감사해요!
            </p>
          </div>
        </div>
      </div>
      <MobileTabBar handle={loginId} />
    </div>
  );

  return (
    <div className="app-layout">
      <div className="app-body">
        <Sidebar activePage="lectures" />

        <div className="main-content">
          <div className="page-header">
            <h1 className="page-title">강의 자료실</h1>
          </div>

          {/* ── 강의 영상 ── */}
          <div style={{ marginBottom: 28 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--md-outline)", letterSpacing: 0.5, marginBottom: 10 }}>
              🎬 강의 영상
            </div>

            {lectures.length === 0 ? (
              <div className="card" style={{ textAlign: "center", padding: "28px 20px", color: "var(--md-outline)" }}>
                <div style={{ fontSize: 13 }}>아직 등록된 자료가 없어요</div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {lectures.map(lec => {
                  const isExpanded = expandedId === lec.id;
                  const embedUrl = lec.youtube_url ? getYoutubeEmbedUrl(lec.youtube_url) : null;
                  const access = lec.requires_approval ? accessRequests[lec.id] : undefined;
                  const isUnlocked = !lec.requires_approval || access?.status === "approved";
                  return (
                    <div key={lec.id} className="card" style={{ padding: 0, overflow: "hidden" }}>
                      <div
                        style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", cursor: "pointer" }}
                        onClick={() => setExpandedId(isExpanded ? null : lec.id)}
                      >
                        <div style={{
                          flexShrink: 0, width: 38, height: 38, borderRadius: 10,
                          background: "var(--md-primary-container)",
                          display: "flex", alignItems: "center", justifyContent: "center",
                        }}>
                          <i className="ti ti-player-play" style={{ fontSize: 17, color: "var(--md-primary)" }} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                            {lec.week_number && (
                              <span style={{ fontSize: 10, fontWeight: 700, background: "var(--md-primary)", color: "#fff", borderRadius: 20, padding: "1px 7px" }}>
                                {lec.week_number}주차
                              </span>
                            )}
                            <span style={{ fontSize: 14, fontWeight: 700, color: "var(--md-on-surface)" }}>{lec.title}</span>
                            {lec.requires_approval && (
                              <i
                                className={`ti ti-${isUnlocked ? "lock-open" : "lock"}`}
                                style={{ fontSize: 13, color: isUnlocked ? "var(--md-success)" : "var(--md-outline)" }}
                              />
                            )}
                          </div>
                          {lec.description && !lec.requires_approval && (
                            <div style={{ fontSize: 12, color: "var(--md-outline)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {lec.description}
                            </div>
                          )}
                        </div>
                        <i className={`ti ti-chevron-${isExpanded ? "up" : "down"}`} style={{ fontSize: 16, color: "var(--md-outline)", flexShrink: 0 }} />
                      </div>

                      {isExpanded && !isUnlocked && (
                        <div style={{ borderTop: "1px solid var(--md-outline-variant)", padding: 16 }}>
                          {access?.status === "pending" ? (
                            <div style={{ textAlign: "center", fontSize: 13, color: "var(--md-outline)", padding: "8px 0" }}>
                              🕐 승인 대기중이에요. 입금 확인 후 열람 가능해요.
                            </div>
                          ) : (
                            <>
                              {access?.status === "rejected" && (
                                <div style={{ fontSize: 12, color: "var(--md-error)", marginBottom: 10, textAlign: "center" }}>
                                  거절됐어요{access.rejected_reason ? `: ${access.rejected_reason}` : ""} — 다시 신청해주세요.
                                </div>
                              )}
                              {lec.description && (
                                <div style={{ fontSize: 12.5, color: "var(--md-outline)", lineHeight: 1.7, marginBottom: 12, whiteSpace: "pre-wrap" }}>
                                  {lec.description}
                                </div>
                              )}

                              <div style={{
                                background: "linear-gradient(150deg, #2A2148 0%, #3D2E6B 55%, #534AB7 100%)",
                                borderRadius: 16, padding: "18px 18px 16px", marginBottom: 14,
                                boxShadow: "0 10px 24px -8px rgba(83,74,183,0.5)", position: "relative", overflow: "hidden",
                              }}>
                                <div style={{
                                  position: "absolute", top: -30, right: -30, width: 110, height: 110,
                                  borderRadius: "50%", background: "rgba(255,255,255,0.06)",
                                }} />
                                <span style={{
                                  display: "inline-flex", alignItems: "center", gap: 4,
                                  fontSize: 10.5, fontWeight: 800, letterSpacing: 0.3, color: "#FFD976",
                                  background: "rgba(255,217,118,0.14)", borderRadius: 20, padding: "3px 10px", marginBottom: 12,
                                }}>
                                  🔒 프리미엄 강의
                                </span>
                                <div style={{ fontSize: 26, fontWeight: 800, color: "#fff", marginBottom: 2 }}>
                                  {PREMIUM_PRICE.toLocaleString("ko-KR")}원
                                </div>
                                <div style={{ fontSize: 12, color: "rgba(255,255,255,0.65)", marginBottom: 16 }}>
                                  입금 확인 후 승인해드려요
                                </div>
                                <div style={{
                                  display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10,
                                  background: "rgba(255,255,255,0.1)", borderRadius: 12, padding: "12px 14px",
                                }}>
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: 10.5, color: "rgba(255,255,255,0.6)", marginBottom: 3 }}>입금 계좌</div>
                                    <div style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>
                                      {PREMIUM_BANK} {PREMIUM_ACCOUNT_NO}
                                    </div>
                                    <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.7)" }}>예금주 {PREMIUM_HOLDER}</div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => { navigator.clipboard?.writeText(PREMIUM_ACCOUNT_NO); }}
                                    style={{
                                      flexShrink: 0, display: "flex", alignItems: "center", gap: 4,
                                      fontSize: 11.5, fontWeight: 700, color: "#2A2148", background: "#fff",
                                      border: "none", borderRadius: 8, padding: "8px 12px", cursor: "pointer",
                                    }}
                                  >
                                    <i className="ti ti-copy" style={{ fontSize: 12 }} />복사
                                  </button>
                                </div>
                              </div>
                              <div className="form-group" style={{ marginBottom: 8 }}>
                                <label className="form-label">입금자명</label>
                                <input
                                  className="form-input"
                                  placeholder="입금하신 분 성함"
                                  value={depositorNames[lec.id] ?? ""}
                                  onChange={e => setDepositorNames(p => ({ ...p, [lec.id]: e.target.value }))}
                                />
                              </div>
                              {applyError[lec.id] && <p className="msg-err">{applyError[lec.id]}</p>}
                              <button
                                className="btn-primary"
                                onClick={() => handleApplyAccess(lec.id)}
                                disabled={applying[lec.id]}
                                style={{ width: "100%", opacity: applying[lec.id] ? 0.6 : 1 }}
                              >
                                {applying[lec.id] ? "처리 중..." : access?.status === "rejected" ? "다시 신청하기" : "신청하기"}
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {isExpanded && isUnlocked && embedUrl && (
                        <div style={{ borderTop: "1px solid var(--md-outline-variant)", padding: 16 }}>
                          <div style={{ position: "relative", width: "100%", paddingBottom: "56.25%", borderRadius: 12, overflow: "hidden", background: "#000" }}>
                            <iframe
                              src={embedUrl}
                              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: "none" }}
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                            />
                          </div>
                        </div>
                      )}

                      {isExpanded && isUnlocked && !embedUrl && (
                        <div style={{ borderTop: "1px solid var(--md-outline-variant)", padding: 16, textAlign: "center", fontSize: 13, color: "var(--md-outline)" }}>
                          영상 준비 중이에요
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── PDF 자료 ── */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--md-outline)", letterSpacing: 0.5, marginBottom: 10 }}>
              📎 자료 다운로드
            </div>

            {materials.length === 0 ? (
              <div className="card" style={{ textAlign: "center", padding: "28px 20px", color: "var(--md-outline)" }}>
                <div style={{ fontSize: 13 }}>아직 등록된 자료가 없어요</div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {materials.map(mat => (
                  <a key={mat.id} href={mat.file_url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
                    <div className="card" style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 16px" }}>
                      <i className="ti ti-file-description" style={{ fontSize: 22, color: "var(--md-primary)", flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--md-on-surface)" }}>{mat.title}</div>
                        {mat.description && (
                          <div style={{ fontSize: 11, color: "var(--md-outline)", marginTop: 2 }}>{mat.description}</div>
                        )}
                      </div>
                      <i className="ti ti-download" style={{ fontSize: 16, color: "var(--md-outline)", flexShrink: 0 }} />
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <MobileTabBar handle={loginId} />
    </div>
  );
}
