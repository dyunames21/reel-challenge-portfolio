"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import MobileTabBar from "@/components/MobileTabBar";
import CreditModal, { type MySub } from "@/components/CreditModal";
import { supabase } from "@/utils/supabase/client";
import EmojiAvatar from "@/components/EmojiAvatar";
import { timeAgo, getWeekStart, getCurrentWeek as getWeekNumber, parseDbDate } from "@/lib/utils";

type CreditOpenData = { creditCount: number; userId: string; mySubs: MySub[] };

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

type Challenge = {
  id: string;
  title: string;
  cohort: number | null;
  start_date: string;
  end_date: string;
  is_active: boolean;
  show_result: boolean;
};

type Submission = {
  id: string;
  user_id: string;
  mission_id: string | null;
  week_number: number;
  reel_url: string;
  title: string | null;
  status: string | null;
  created_at: string;
  challenge_id: string | null;
};

type FeedItem = {
  id: string;
  reel_url: string;
  title: string | null;
  week_number: number | null;
  created_at: string;
  user_id: string;
  username: string;
  character_emoji: string | null;
  comment_count: number;
};

type Announcement = {
  id: string;
  title: string | null;
  link_url: string | null;
  link_label: string | null;
  is_pinned: boolean | null;
  created_at: string;
};

type LbEntry = {
  user_id: string;
  profiles: {
    id: string;
    username: string;
    instagram_handle: string;
    total_points: number;
    role: string | null;
    character_emoji: string | null;
  } | null;
};

type ProfileRow = {
  id: string;
  username: string;
  instagram_handle: string;
  total_points: number;
  role: string | null;
  character_emoji: string | null;
};

type FeedbackRank = {
  userId: string;
  username: string;
  character_emoji: string | null;
  count: number;
};

function getCurrentWeek(challenge: Challenge): number {
  return getWeekNumber(challenge.start_date);
}

const PARTICLE_COLORS = ["#534AB7", "#AFA9EC", "#3C3489", "#EEEDFE"];
const RANK_BG = ["#FFF8EC", "#F5F5F2", "#EDFAF4", "#F0EEFF"];

function spawnParticles(count = 5) {
  for (let i = 0; i < count; i++) {
    const el = document.createElement("div");
    el.className = "particle";
    const color = PARTICLE_COLORS[Math.floor(Math.random() * PARTICLE_COLORS.length)];
    el.style.left = "calc(50vw - 3px)";
    el.style.top = "calc(50vh - 3px)";
    el.style.background = color;
    el.style.setProperty("--tx", `${Math.round(Math.random() * 300 - 150)}px`);
    el.style.setProperty("--ty", `${Math.round(Math.random() * 300 - 200)}px`);
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1300);
  }
}

function Shimmer({ height }: { height: number | string }) {
  return <div className="shimmer-box" style={{ height }} />;
}

export default function DashboardPage() {
  const router = useRouter();

  const [profile, setProfile]             = useState<Profile | null>(null);
  const [challenge, setChallenge]         = useState<Challenge | null>(null);
  const [showResultBanner, setShowResultBanner] = useState(false);
  const [mySubmissions, setMySubmissions] = useState<Submission[]>([]);
  const [leaderboard, setLeaderboard]     = useState<LbEntry[]>([]);
  const [feedbackRanking, setFeedbackRanking] = useState<FeedbackRank[]>([]);
  const [myRank, setMyRank]               = useState<number | null>(null);
  const [latestFeeds, setLatestFeeds]     = useState<FeedItem[]>([]);
  const [feedbackedIds, setFeedbackedIds] = useState<Set<string>>(new Set());
  const [weekFeedbackCount, setWeekFeedbackCount] = useState(0);
  const [feedActiveIdx, setFeedActiveIdx] = useState(0);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading]             = useState(true);
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditModalData, setCreditModalData] = useState<CreditOpenData | null>(null);
  const [mobileCreditCount, setMobileCreditCount] = useState(0);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const confettiFired = useRef(false);

  const showToast = (msg: string, type: "ok" | "err" = "ok") => {
    setToast({ msg, err: type === "err" });
    setTimeout(() => setToast(null), 3000);
  };
  const feedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const startFeedTimer = (length: number) => {
    if (feedTimerRef.current) clearInterval(feedTimerRef.current);
    if (length <= 1) return;
    feedTimerRef.current = setInterval(() => {
      setFeedActiveIdx(i => (i + 1) % length);
    }, 3000);
  };

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const uid = user.id;

      const [{ data: dash }, { data: profileWithChal }] = await Promise.all([
        supabase.rpc("get_dashboard_data", { p_user_id: uid }),
        supabase.from("profiles").select("applied_challenge_id, credit_count").eq("id", uid).single(),
      ]);

      if (!dash) { setLoading(false); return; }

      type DashData = {
        profile: Profile | null;
        challenge: Challenge | null;
        my_submissions: Submission[] | null;
        leaderboard: (ProfileRow & { user_id: string })[] | null;
        my_rank: number | null;
        feeds: (FeedItem)[] | null;
        announcements: Announcement[] | null;
        my_feedback_ids: string[] | null;
        week_feedback_count: number;
        feedback_ranking: { user_id: string; username: string; character_emoji: string | null; role: string | null; count: number }[] | null;
      };

      const d = dash as DashData;

      setProfile(d.profile ?? null);
      setMobileCreditCount((profileWithChal as any)?.credit_count ?? 0);

      // applied_challenge_id 기준으로 챌린지 오버라이드
      const appliedId = (profileWithChal as any)?.applied_challenge_id ?? null;
      let userChal: Challenge | null = null;
      if (appliedId) {
        const { data: chalData } = await supabase.from("challenges").select("id, title, start_date, end_date, cohort, show_result").eq("id", appliedId).single();
        userChal = (chalData as Challenge) ?? null;
      }

      const { data: latestChalData } = await supabase.from("challenges").select("id").order("cohort", { ascending: false }).limit(1).maybeSingle();
      const isLatestCohort = !!userChal && !!latestChalData && userChal.id === (latestChalData as { id: string }).id;

      const activeChal = userChal ?? d.challenge ?? null;
      const viewEndedSeason = sessionStorage.getItem("reel_view_ended_season") === "1";
      if (
        !isLatestCohort &&
        activeChal &&
        new Date(activeChal.end_date) < new Date() &&
        d.profile?.role !== "admin" &&
        !viewEndedSeason
      ) {
        router.replace("/season-ended");
        return;
      }
      setChallenge(activeChal);

      // show_result: applied_challenge 쿼리에 있으면 그대로, RPC 경유면 별도 조회
      if (activeChal) {
        const sr = userChal
          ? userChal.show_result
          : await supabase.from("challenges").select("show_result").eq("id", activeChal.id).single()
              .then(({ data }) => (data as { show_result: boolean } | null)?.show_result ?? false);
        setShowResultBanner(!!sr);
      }

      if (!activeChal) { setLoading(false); return; }

      const weekNow = getCurrentWeek(activeChal);
      const myS = d.my_submissions ?? [];
      setMySubmissions(myS);
      setAnnouncements(d.announcements ?? []);
      setLatestFeeds((d.feeds ?? []).sort((a, b) => parseDbDate(b.created_at).getTime() - parseDbDate(a.created_at).getTime()));
      setFeedbackedIds(new Set(d.my_feedback_ids ?? []));
      setWeekFeedbackCount(d.week_feedback_count ?? 0);
      setMyRank(d.my_rank ?? null);

      const lbEntries: LbEntry[] = (d.leaderboard ?? []).map(e => ({
        user_id: e.user_id,
        profiles: { id: e.user_id, username: e.username, instagram_handle: e.instagram_handle, total_points: e.total_points, role: e.role, character_emoji: e.character_emoji },
      }));
      setLeaderboard(lbEntries.filter(e => e.profiles?.username !== (process.env.NEXT_PUBLIC_EXCLUDED_USERNAME ?? "")).slice(0, 5));

      // RPC feedback_ranking은 3개 제한이라 직접 쿼리
      const weekStart = getWeekStart();
      // 2기 시연일(2026-07-06)에 남긴 피드백도 1주차 집계에 포함시키기 위한 예외 처리.
      // 1주차일 때만, 그리고 딱 이 날짜만 좁게 적용해서 이후 시즌 1주차 계산엔 영향 없음.
      const DEMO_DAY_START = new Date("2026-07-06T00:00:00+09:00");
      const fbRangeStart = weekNow === 1 && weekStart.getTime() > DEMO_DAY_START.getTime()
        ? DEMO_DAY_START
        : weekStart;
      const [{ data: fbProfiles }, { data: fbSubs }, { data: fbComments }] = await Promise.all([
        supabase.from("profiles")
          .select("id, username, character_emoji, approved_at")
          .eq("role", "member").eq("approval_status", "approved")
          .neq("instagram_handle", process.env.NEXT_PUBLIC_EXCLUDED_HANDLE ?? "")
          .neq("username", process.env.NEXT_PUBLIC_EXCLUDED_USERNAME ?? ""),
        supabase.from("submissions")
          .select("id")
          .eq("challenge_id", activeChal.id)
          .is("mission_id", null)
          .eq("status", "approved")
          .gte("created_at", fbRangeStart.toISOString())
          .limit(500),
        supabase.from("comments")
          .select("id, user_id, submission_id, created_at")
          .gte("created_at", fbRangeStart.toISOString())
          .is("parent_comment_id", null)
          .limit(500),
      ]);
      const validSubIds = new Set(((fbSubs ?? []) as { id: string }[]).map(s => s.id));
      const profMap2 = Object.fromEntries(((fbProfiles ?? []) as { id: string; username: string; character_emoji: string | null; approved_at: string | null }[]).map(p => [p.id, p]));
      const fbCountMap: Record<string, number> = {};
      ((fbComments ?? []) as { id: string; user_id: string; submission_id: string; created_at: string }[]).forEach(c => {
        if (!validSubIds.has(c.submission_id)) return;
        const prof = profMap2[c.user_id];
        if (!prof) return;
        if (prof.approved_at && c.created_at < prof.approved_at) return;
        fbCountMap[c.user_id] = (fbCountMap[c.user_id] ?? 0) + 1;
      });
      setFeedbackRanking(
        Object.entries(fbCountMap)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([id, count]) => ({
            userId: id,
            username: profMap2[id]?.username ?? "-",
            character_emoji: profMap2[id]?.character_emoji ?? null,
            count,
          }))
      );

      const weekCount = myS.filter(
        s => s.mission_id === null && s.week_number === weekNow && s.status !== "rejected"
      ).length;
      const confettiKey = `confetti_done_${uid}_${activeChal.id}_w${weekNow}`;
      if (weekCount >= 2 && !confettiFired.current && !localStorage.getItem(confettiKey)) {
        confettiFired.current = true;
        localStorage.setItem(confettiKey, "1");
        setTimeout(() => spawnParticles(5), 500);
      }

      setLoading(false);
    };
    load();
  }, [router]);

  useEffect(() => {
    startFeedTimer(latestFeeds.length);
    return () => { if (feedTimerRef.current) clearInterval(feedTimerRef.current); };
  }, [latestFeeds.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentWeek = challenge ? getCurrentWeek(challenge) : 1;

  const weekMainCount = (mySubmissions ?? []).filter(
    (s) => s.mission_id === null &&
           s.status !== "rejected" &&
           s.week_number === currentWeek
  ).length;

  const newAnnouncementCount = useMemo(() =>
    announcements.filter(a => Date.now() - parseDbDate(a.created_at).getTime() < 7 * 86400000).length,
    [announcements]
  );

  if (loading) {
    return (
      <div className="app-layout">
        <div className="app-body">
          <Sidebar activePage="dashboard" onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />
          <main className="main-content">
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="card" style={{ padding: 20 }}>
                <div className="skeleton" style={{ height: 16, width: "60%", marginBottom: 12 }} />
                <div className="skeleton" style={{ height: 6, marginBottom: 8 }} />
                <div className="skeleton" style={{ height: 12, width: "40%" }} />
              </div>
              <div className="card" style={{ padding: 20 }}>
                <div className="skeleton" style={{ height: 16, width: "50%", marginBottom: 10 }} />
                {[1,2,3].map(i => <div key={i} className="skeleton" style={{ height: 44, marginBottom: 8 }} />)}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="card" style={{ padding: 20 }}>
                  <div className="skeleton" style={{ height: 14, width: "70%", marginBottom: 12 }} />
                  {[1,2,3].map(i => <div key={i} className="skeleton" style={{ height: 36, marginBottom: 6 }} />)}
                </div>
                <div className="card" style={{ padding: 20 }}>
                  <div className="skeleton" style={{ height: 14, width: "70%", marginBottom: 12 }} />
                  {[1,2,3].map(i => <div key={i} className="skeleton" style={{ height: 36, marginBottom: 6 }} />)}
                </div>
              </div>
            </div>
          </main>
        </div>
        <MobileTabBar activePage="dashboard" username={(profile as any)?.login_id} />
      </div>
    );
  }

  return (
    <div className="app-layout">
      <div className="app-body">
        <Sidebar activePage="dashboard" onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />

        <main className="main-content">

          {/* ── 최종결과 발표 배너 ── */}
          {showResultBanner && (
            <div
              onClick={() => router.push("/result")}
              style={{
                cursor: "pointer",
                background: "linear-gradient(135deg, #7B6FD4 0%, #B67ED4 100%)",
                borderRadius: 16,
                padding: "18px 20px",
                marginBottom: 16,
                textAlign: "center",
                boxShadow: "0 4px 20px rgba(123,111,212,0.35)",
              }}
            >
              <div style={{ fontSize: 24, marginBottom: 6 }}>🎉🏆🎊</div>
              <div style={{ fontSize: 17, fontWeight: 800, color: "#fff", marginBottom: 4 }}>
                {challenge?.cohort ? `${challenge.cohort}기` : ""} 최종결과 발표!
              </div>
              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.75)", fontWeight: 600 }}>
                탭해서 최종 순위 확인하기 →
              </div>
            </div>
          )}

          {/* ── 1. 메인미션 달성현황 ── */}
          <div className="card card-featured dash-f1">

            <div className="card-header">
              <div className="card-accent-bar card-accent-bar-purple" />
              <span className="card-header-title">메인미션 달성현황</span>
            </div>

            {weekMainCount === 0 ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "12px 0 4px" }}>
                <span className="emoji-wobble">😴</span>
                <div style={{ fontSize: 18, fontWeight: 800, color: "var(--md-on-surface)" }}>이번 주 아직 미완료</div>
                <div style={{ fontSize: 13, color: "var(--md-outline)" }}>1·2번째 업로드 각 +60P · 주 2회 완주</div>
                <button className="btn-mission" onClick={() => router.push("/mission")}>
                  ▶ 인증하러 가기 (+60P)
                </button>
              </div>
            ) : weekMainCount === 1 ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "12px 0 4px" }}>
                <span className="emoji-wobble">💪</span>
                <div style={{ fontSize: 18, fontWeight: 800, color: "var(--md-on-surface)" }}>하나 더 올리면 완료!</div>
                <div style={{ fontSize: 13, color: "var(--md-outline)" }}>2번째도 +60P · 주 2회 완주 인정</div>
                <button className="btn-mission" onClick={() => router.push("/mission")}>
                  ▶ 2번째 올리기 (+60P)
                </button>
              </div>
            ) : weekMainCount < 6 ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "12px 0 4px" }}>
                <span className="emoji-wobble">🎉</span>
                <div style={{ fontSize: 18, fontWeight: 800, color: "var(--md-on-surface)" }}>이번 주 완료!</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--md-success)" }}>
                  {weekMainCount}회 제출 · {120 + (weekMainCount - 2) * 20}P 획득
                </div>
                <div style={{ background: "var(--md-primary-container)", borderRadius: 12, padding: 12, marginTop: 4, width: "100%" }}>
                  <div style={{ fontSize: 12, color: "var(--md-primary)", marginBottom: 10, textAlign: "center" }}>
                    3~6회 추가 업로드 시 회당 +20P
                  </div>
                  <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} style={{
                        width: 28, height: 8, borderRadius: 4,
                        background: i < weekMainCount - 1 ? "var(--md-primary)" : "#DDD8FF",
                        transition: "background 0.3s ease",
                      }} />
                    ))}
                  </div>
                </div>
                <button className="btn-secondary" onClick={() => router.push("/mission")}>
                  + 추가로 올리기 (+20P)
                </button>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "12px 0 4px" }}>
                <span className="emoji-wobble">🏆</span>
                <div style={{ fontSize: 18, fontWeight: 800, color: "var(--md-on-surface)" }}>이번 주 최대 달성!</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--md-success)" }}>6회 완료 · 최대 포인트 획득</div>
              </div>
            )}

            <hr style={{ border: "none", borderTop: "1px dashed var(--md-outline-variant)", margin: "4px 0 14px" }} />

            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--md-on-surface)", marginBottom: 8 }}>🎯 피드백 미션</div>
                <div style={{ height: 6, background: "var(--md-primary-container)", borderRadius: 3, overflow: "hidden", marginBottom: 8 }}>
                  <div style={{
                    height: "100%", borderRadius: 3,
                    width: `${Math.min(weekFeedbackCount, 10) / 10 * 100}%`,
                    background: "var(--md-gradient-primary)",
                    transition: "width 0.6s cubic-bezier(0.22,1,0.36,1)",
                  }} />
                </div>
                <div style={{ fontSize: 11, fontWeight: 600, color: weekFeedbackCount >= 10 ? "var(--md-success)" : "var(--md-primary)" }}>
                  {weekFeedbackCount >= 10
                    ? "이번 주 미션 완료! 🎉"
                    : weekFeedbackCount === 0
                    ? "이번 주 미션! 피드백 10개"
                    : `미션 완료까지 ${10 - weekFeedbackCount}개 남았어요 🔥`}
                </div>
              </div>
              <div style={{ background: weekFeedbackCount >= 10 ? "var(--md-success-container)" : "var(--md-primary-container)", color: weekFeedbackCount >= 10 ? "var(--md-success)" : "var(--md-primary)", fontSize: 13, fontWeight: 800, padding: "8px 14px", borderRadius: 10, flexShrink: 0 }}>
                {Math.min(weekFeedbackCount, 10)} / 10
              </div>
            </div>

            <div
              style={{ marginTop: 10, fontSize: 12, color: "var(--md-primary)", fontWeight: 600, cursor: "pointer" }}
              onClick={() => router.push("/feed")}
            >
              멤버들 피드백하러 가기 →
            </div>

            <div className="mobile-only" style={{ marginTop: 14 }}>
              <div style={{
                display: "flex", alignItems: "center", gap: 10,
                background: "linear-gradient(135deg, #FFFDE7, #FFF8E1)",
                border: "1.5px solid rgba(255,200,0,0.35)",
                borderRadius: 12, padding: "10px 14px",
              }}>
                <span style={{ fontSize: 20 }}>🎫</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "var(--md-on-surface)" }}>타미 피드백 티켓 {mobileCreditCount}개</div>
                  <div style={{ fontSize: 11, color: "var(--md-outline)", marginTop: 1 }}>타미님께 피드백 요청에 사용해요</div>
                </div>
                <button
                  onClick={() => {
                    const mySubs = mySubmissions
                      .filter(s => s.status === "approved" && s.mission_id == null)
                      .map(s => ({ id: s.id, title: s.title, week_number: s.week_number ?? null, reel_url: s.reel_url }));
                    setCreditModalData({ creditCount: mobileCreditCount, userId: profile?.id ?? "", mySubs });
                    setCreditModalOpen(true);
                  }}
                  style={{ fontSize: 12, fontWeight: 700, padding: "7px 14px", borderRadius: 8, background: "var(--md-primary)", color: "#fff", border: "none", cursor: "pointer", flexShrink: 0 }}
                >
                  사용하기
                </button>
              </div>
            </div>
          </div>

          {/* ── 2. 공지사항 ── */}
          <div className="card dash-f2">
            <div className="card-header">
              <div className="card-accent-bar card-accent-bar-gold" />
              <i className="ti ti-bell icon-sm icon-gold" />
              <span className="card-header-title">공지사항</span>
              {newAnnouncementCount > 0 && (
                <span className="pill pill-purple">{newAnnouncementCount}개 새 공지</span>
              )}
            </div>

            {announcements.length === 0 ? (
              <div className="notice-empty">
                <i className="ti ti-bell-off" />
                <span>등록된 공지사항이 없어요</span>
              </div>
            ) : announcements.map(a => {
              const isNew = Date.now() - parseDbDate(a.created_at).getTime() < 7 * 86400000;
              return (
                <div key={a.id} className="ann-item">
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    {a.is_pinned ? (
                      <span className="ann-badge-pinned">공지</span>
                    ) : isNew ? (
                      <span className="ann-badge-new">NEW</span>
                    ) : null}
                    {a.title && <span className="ann-title">{a.title}</span>}
                    {a.link_url && (
                      <a href={a.link_url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none", flexShrink: 0 }}>
                        <button style={{
                          fontSize: "12px", padding: "4px 10px", borderRadius: "6px",
                          background: "var(--md-primary-container)", color: "var(--md-primary)",
                          border: "none", cursor: "pointer", fontWeight: 600,
                        }}>
                          {a.link_label ?? "바로가기"} ↗
                        </button>
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* ── 3. 멤버 콘텐츠 캐러셀 ── */}
          <div className="card dash-f3">
            <div className="card-header">
              <div className="card-accent-bar card-accent-bar-pink" />
              <i className="ti ti-brand-instagram icon-sm icon-pink" />
              <span className="card-header-title">멤버 콘텐츠</span>
              {latestFeeds.length > 0 && (
                <span className="pill pill-pink">{latestFeeds.length}개 업로드</span>
              )}
            </div>

            {latestFeeds.length === 0 ? (
              <div className="notice-empty">
                <i className="ti ti-video-off" />
                <span>업로드된 콘텐츠가 없어요</span>
              </div>
            ) : (
              <>
                <div style={{ overflow: "hidden" }}>
                  <div style={{
                    display: "flex",
                    transition: "transform 0.5s cubic-bezier(0.22,1,0.36,1)",
                    transform: `translateX(-${feedActiveIdx * 100}%)`,
                  }}>
                    {latestFeeds.map(f => {
                      const isMe = f.user_id === profile?.id;
                      const hasFed = feedbackedIds.has(f.id);
                      return (
                        <div
                          key={f.id}
                          style={{
                            width: "100%", flexShrink: 0,
                            display: "flex", alignItems: "center", gap: 12,
                            padding: "10px 12px",
                            background: "#F8F7FF", borderRadius: 12,
                            border: "0.5px solid #E8E4FF",
                            cursor: "pointer", boxSizing: "border-box",
                          }}
                          onClick={() => router.push(`/submissions/${f.id}`)}
                        >
                          <div style={{
                            width: 52, height: 52, borderRadius: 10, flexShrink: 0,
                            background: "var(--md-primary-container)",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            fontSize: 28,
                          }}>
                            <EmojiAvatar emoji={f.character_emoji ?? ""} userId={f.user_id} size={36} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
                              <span style={{ fontSize: 14, fontWeight: 700, color: "var(--md-on-surface)" }}>{f.username}</span>
                              {f.week_number && (
                                <span style={{ fontSize: 10, fontWeight: 700, background: "#EEEDFE", color: "#534AB7", borderRadius: 20, padding: "1px 6px" }}>{f.week_number}주차</span>
                              )}
                            </div>
                            {f.title && (
                              <div style={{ fontSize: 12, color: "#4A4966", marginBottom: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.title}</div>
                            )}
                            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11 }}>
                              <span style={{ color: "var(--md-outline)" }}>{timeAgo(f.created_at)}</span>
                              <span style={{ color: f.comment_count === 0 ? "var(--md-error)" : "var(--md-primary)", fontWeight: 600 }}>
                                피드백 {f.comment_count}개
                              </span>
                            </div>
                          </div>
                          {!isMe && (
                            hasFed ? (
                              <button disabled style={{ fontSize: 11, fontWeight: 700, padding: "5px 10px", borderRadius: 8, background: "var(--md-success-container)", color: "var(--md-success)", border: "none", cursor: "default" }}>
                                완료
                              </button>
                            ) : (
                              <button
                                onClick={e => { e.stopPropagation(); router.push(`/submissions/${f.id}`); }}
                                style={{ fontSize: 11, fontWeight: 700, padding: "5px 10px", borderRadius: 8, background: "#534AB7", color: "#fff", border: "none", cursor: "pointer", whiteSpace: "nowrap" }}
                              >
                                피드백 달기
                              </button>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "center", gap: 5, marginTop: 10 }}>
                  {latestFeeds.map((_, i) => (
                    <div
                      key={i}
                      onClick={() => { setFeedActiveIdx(i); startFeedTimer(latestFeeds.length); }}
                      style={{
                        height: 4, borderRadius: 2, cursor: "pointer",
                        transition: "width 0.2s, background 0.2s",
                        width: i === feedActiveIdx ? 14 : 4,
                        background: i === feedActiveIdx ? "#534AB7" : "#C8C6D8",
                      }}
                    />
                  ))}
                </div>

                <div
                  style={{ marginTop: 12, fontSize: 13, color: "#534AB7", fontWeight: 600, cursor: "pointer" }}
                  onClick={() => router.push("/feed")}
                >
                  멤버들의 콘텐츠 보러가기 →
                </div>
              </>
            )}
          </div>

          {/* ── 4. 계정 상담 신청 (모바일 전용) ── */}
          <div className="mobile-only card" style={{ background: "linear-gradient(135deg, #F4F3FF 0%, #EDE9FF 100%)", border: "1.5px solid #D4CFFF" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ fontSize: 32, flexShrink: 0 }}>🎥</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: "var(--md-primary)", marginBottom: 3 }}>계정 상담신청하기</div>
                <div style={{ fontSize: 12, color: "#6B6990", lineHeight: 1.55 }}>타미님과 줌 상담을 신청해요.</div>
              </div>
              <button
                onClick={() => router.push("/consulting")}
                style={{ padding: "8px 14px", borderRadius: 10, background: "var(--md-primary)", color: "#fff", fontSize: 12, fontWeight: 700, border: "none", cursor: "pointer", flexShrink: 0 }}
              >
                신청하기 →
              </button>
            </div>
          </div>

          {/* ── 5. 랭킹 그리드 ── */}
          <div className="grid-2 dash-f4">

            {/* 이번 주 랭킹 */}
            <div className="card">
              <div className="card-header">
                <div className="card-accent-bar card-accent-bar-gold" />
                <i className="ti ti-trophy icon-sm icon-gold" />
                <span className="card-header-title">전체 랭킹</span>
              </div>

              {leaderboard.length === 0 ? (
                <p className="mission-week-info">랭킹 데이터가 없습니다.</p>
              ) : (
                <>
                  {leaderboard.map((entry, idx) => {
                    const isMe = entry.user_id === profile?.id;
                    return (
                      <div
                        key={entry.user_id}
                        className={`dash-rank-row${isMe ? " dash-rank-me" : ""}`}
                        style={{ background: isMe ? undefined : (RANK_BG[idx] ?? "transparent"), cursor: entry.profiles?.instagram_handle ? "pointer" : "default" }}
                        onClick={() => entry.profiles?.instagram_handle && window.open(`https://instagram.com/${entry.profiles.instagram_handle.replace(/^@/, "")}`, "_blank")}
                      >
                        <span className="rank-medal">
                          {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}
                        </span>
                        <div className="emoji-avatar emoji-avatar-sm">
                          <EmojiAvatar emoji={entry.profiles?.character_emoji ?? ""} userId={entry.user_id} size={26} />
                        </div>
                        <span className={idx === 0 ? "rank-item-name-gold" : isMe ? "rank-item-name-me" : "rank-item-name"}>
                          {entry.profiles?.username ?? "-"}
                        </span>
                        <span className={idx === 0 ? "rank-item-pts-gold" : isMe ? "rank-item-pts-me" : "rank-item-pts"}>
                          {entry.profiles?.total_points ?? 0}P
                        </span>
                      </div>
                    );
                  })}

                  {myRank !== null && myRank > 5 && (
                    <>
                      <div className="divider-dashed" />
                      <div className="dash-rank-row dash-rank-me">
                        <span className="rank-me-num">#{myRank}</span>
                        <div className="emoji-avatar emoji-avatar-sm">
                          <EmojiAvatar emoji={profile?.character_emoji ?? ""} userId={profile?.id ?? ""} size={26} />
                        </div>
                        <span className="rank-item-name-me">{profile?.username}</span>
                        <span className="rank-item-pts-me">{profile?.total_points ?? 0}P</span>
                      </div>
                    </>
                  )}
                </>
              )}

              <div className="link-more" onClick={() => router.push("/leaderboard")}>
                전체 순위 보기 →
              </div>
            </div>

            {/* 피드백 순위 */}
            <div className="card">
              <div className="card-header">
                <div className="card-accent-bar card-accent-bar-pink" />
                <i className="ti ti-message icon-sm icon-pink" />
                <span className="card-header-title">이번 주 피드백 순위</span>
              </div>

              {feedbackRanking.length === 0 ? (
                <p className="mission-week-info" style={{ color: "var(--md-outline)", fontSize: 13 }}>
                  아직 피드백이 없어요
                </p>
              ) : feedbackRanking.map((entry, idx) => (
                <div key={entry.userId} className="dash-rank-row" style={{ background: RANK_BG[idx] ?? "transparent" }}>
                  <span className="rank-medal">
                    {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}
                  </span>
                  <div className="emoji-avatar emoji-avatar-sm">
                    <EmojiAvatar emoji={entry.character_emoji ?? ""} userId={entry.userId} size={26} />
                  </div>
                  <span className="rank-item-name">{entry.username}</span>
                  <span style={{ marginLeft: "auto", fontSize: 14, fontWeight: 800, color: "var(--md-primary)" }}>
                    {entry.count}개
                  </span>
                </div>
              ))}
            </div>

          </div>

        </main>
      </div>
      <MobileTabBar activePage="dashboard" username={(profile as any)?.login_id} />
      <CreditModal
        isOpen={creditModalOpen}
        onClose={() => setCreditModalOpen(false)}
        creditCount={creditModalData?.creditCount ?? 0}
        userId={creditModalData?.userId ?? ""}
        mySubmissions={creditModalData?.mySubs ?? []}
        onSuccess={() => {
          setMobileCreditCount(c => Math.max(0, c - 1));
          window.dispatchEvent(new Event("profile-updated"));
          setCreditModalOpen(false);
        }}
        showToast={(msg) => showToast(msg)}
        feedbackCount={weekFeedbackCount}
      />
      {toast && <div className={`toast${toast.err ? " toast-err" : ""}`}>{toast.msg}</div>}
    </div>
  );
}
