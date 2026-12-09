"use client";

import { useEffect, useMemo, useState } from "react";
import confetti from "canvas-confetti";
import Sidebar from "@/components/Sidebar";
import MobileTabBar from "@/components/MobileTabBar";
import CreditModal, { type MySub } from "@/components/CreditModal";
import { supabase } from "@/utils/supabase/client";
import { getErrorMessage, getCurrentWeek as getWeekNumber, getWeekStart, parseDbDate } from "@/lib/utils";

type CreditOpenData = { creditCount: number; userId: string; mySubs: MySub[] };

type Mission = {
  id: string;
  title: string;
  description: string;
  points: number;
  mission_type: "weekly" | "sub";
  week_number: number;
  is_active: boolean;
  deadline: string | null;
  challenge_id: string | null;
};

type Profile = {
  id: string;
  username: string;
  total_points: number;
};

type Challenge = {
  id: string;
  title: string;
  start_date: string;
};

type Submission = {
  id: string;
  user_id: string;
  mission_id: string | null;
  week_number: number | null;
  reel_url: string;
  comment: string | null;
  created_at: string;
  points_earned: number | null;
  status: string | null;
};

function getCurrentWeek(challengeOrDate: Challenge | string): number {
  const startDate = typeof challengeOrDate === "string" ? challengeOrDate : challengeOrDate.start_date;
  return getWeekNumber(startDate);
}

function getMaxCount(title: string): number {
  if (title.includes("스토리")) return 7;
  if (title.includes("피드백")) return 7;
  return 1;
}

const SUB_ACCENT_COLORS = ["#534AB7", "#3B6D11", "#BA7517", "#D4537E"];
const SUB_ACCENT_BGS    = ["#EEEDFE", "#EAF3DE", "#FAEEDA", "#FBEAF0"];
const SUB_ACCENT_TEXTS  = ["#534AB7", "#3B6D11", "#633806", "#993556"];
function getAccent(idx: number) {
  const i = Math.min(idx, 3);
  return { color: SUB_ACCENT_COLORS[i], bg: SUB_ACCENT_BGS[i], text: SUB_ACCENT_TEXTS[i] };
}

const fireConfetti = () => {
  const end = Date.now() + 1500;
  const colors = ["#534AB7", "#AFA9EC", "#BA7517", "#ffffff", "#EEEDFE"];
  const frame = () => {
    confetti({ particleCount: 3, angle: 60, spread: 55, origin: { x: 0 }, colors, shapes: ["square"], scalar: 1.2 });
    confetti({ particleCount: 3, angle: 120, spread: 55, origin: { x: 1 }, colors, shapes: ["square"], scalar: 1.2 });
    if (Date.now() < end) requestAnimationFrame(frame);
  };
  frame();
};

export default function MissionPage() {
  const [profile, setProfile]           = useState<Profile | null>(null);
  const [challenge, setChallenge]       = useState<Challenge | null>(null);
  const [missions, setMissions]         = useState<Mission[]>([]);
  const [mySubmissions, setMySubmissions] = useState<Submission[]>([]);

  const [missionTab, setMissionTab]   = useState<"main" | "sub">("main");
  const [showForm, setShowForm]       = useState(false);

  const [mainUrl, setMainUrl]           = useState("");
  const [mainTitle, setMainTitle]       = useState("");
  const [mainComment, setMainComment]   = useState("");
  const [mainSubmitting, setMainSubmitting] = useState(false);
  const [mainMessage, setMainMessage]   = useState<string | null>(null);
  const [mainError, setMainError]       = useState<string | null>(null);
  const [mainFlash, setMainFlash]       = useState(false);

  const [subFiles, setSubFiles]         = useState<Record<string, File | null>>({});
  const [subSubmitting, setSubSubmitting] = useState<Record<string, boolean>>({});
  const [subMessages, setSubMessages]   = useState<Record<string, string | null>>({});
  const [subErrors, setSubErrors]       = useState<Record<string, string | null>>({});
  const [subFlash, setSubFlash]         = useState<Record<string, boolean>>({});

  const [loading, setLoading] = useState(true);
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditModalData, setCreditModalData] = useState<CreditOpenData | null>(null);

  useEffect(() => {
    if (!mainMessage) return;
    const t = setTimeout(() => setMainMessage(null), 4000);
    return () => clearTimeout(t);
  }, [mainMessage]);

  useEffect(() => {
    if (!mainError) return;
    const t = setTimeout(() => setMainError(null), 3000);
    return () => clearTimeout(t);
  }, [mainError]);

  /* ── Derived ── */

  const subMissions = useMemo(
    () => missions.filter(m => m.mission_type === "sub" && m.is_active),
    [missions]
  );

  const currentWn = challenge
    ? getCurrentWeek(challenge.start_date)
    : 1;

  const weekMainCount = useMemo(
    () => mySubmissions.filter(s => s.mission_id === null && s.week_number === currentWn && s.status !== "rejected").length,
    [mySubmissions, currentWn]
  );

  const weekPointsEarned = useMemo(
    () => mySubmissions.filter(s => s.week_number === currentWn && s.status !== "rejected").reduce((sum, s) => sum + (s.points_earned ?? 0), 0),
    [mySubmissions, currentWn]
  );

  const weekMainPoints = useMemo(
    () => mySubmissions.filter(s => s.week_number === currentWn && s.mission_id === null && s.status !== "rejected").reduce((sum, s) => sum + (s.points_earned ?? 0), 0),
    [mySubmissions, currentWn]
  );

  const getSubWeekCount = (missionId: string) =>
    mySubmissions.filter(s => s.mission_id === missionId && s.week_number === currentWn && s.status !== "rejected").length;

  const isTodayDone = (missionId: string) => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    return mySubmissions.some(
      s => s.mission_id === missionId && s.status !== "rejected" && parseDbDate(s.created_at) >= todayStart
    );
  };

  /* ── Data loading ── */

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const uid = user.id;

    const [{ data: me }, { data: mine }, { data: ms }] = await Promise.all([
      supabase.from("profiles").select("id, username, total_points, applied_challenge_id").eq("id", uid).single(),
      supabase.from("submissions")
        .select("id, user_id, mission_id, week_number, reel_url, comment, created_at, points_earned, status")
        .eq("user_id", uid)
        .limit(50),
      supabase.from("missions")
        .select("id, title, description, points, mission_type, week_number, is_active, deadline, challenge_id")
        .eq("is_active", true)
        .order("id")
        .limit(50),
    ]);

    const appliedId = (me as any)?.applied_challenge_id ?? null;
    let activeChal: Challenge | null = null;
    if (appliedId) {
      const { data: chalData } = await supabase.from("challenges").select("id, title, start_date").eq("id", appliedId).single();
      activeChal = (chalData as Challenge) ?? null;
    }
    setProfile((me as Profile) ?? null);
    setChallenge(activeChal);
    setMySubmissions((mine as Submission[]) ?? []);
    setMissions(activeChal
      ? ((ms as Mission[]) ?? []).filter(m => m.challenge_id === activeChal.id)
      : []
    );

    setLoading(false);
  };

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Submit main ── */

  const submitMain = async () => {
    if (!profile || !challenge || mainSubmitting || weekMainCount >= 6) return;
    if (!mainTitle.trim()) { setMainError("제목을 입력해주세요."); return; }
    if (!mainUrl.trim()) { setMainError("URL을 입력해주세요."); return; }
    if (!mainUrl.includes("instagram.com")) { setMainError("인스타그램 URL을 입력해주세요."); return; }
    if (!/instagram\.com\/(p|reel|reels)\/[A-Za-z0-9_-]+/.test(mainUrl)) { setMainError("게시물 또는 릴스 URL을 입력해주세요. (계정 URL 불가)"); return; }
    setMainError(null);
    setMainSubmitting(true);
    try {
      const wn = getCurrentWeek(challenge.start_date);

      const { data: result, error: rpcErr } = await supabase.rpc("submit_main_reel", {
        p_user_id: profile.id,
        p_challenge_id: challenge.id,
        p_week_number: wn,
        p_reel_url: mainUrl,
        p_title: mainTitle || null,
        p_comment: mainComment || null,
      });
      if (rpcErr) throw rpcErr;

      const { id: newSubId, points_earned: pointsEarned } = result as { id: string; points_earned: number };

      try {
        const adminId = process.env.NEXT_PUBLIC_ADMIN_USER_ID;
        if (adminId && newSubId) {
          await supabase.from("notifications").insert({
            user_id: adminId,
            type: "new_submission",
            submission_id: newSubId,
            sender_name: profile.username,
            is_read: false,
          });
        }
      } catch { /* ignore */ }

      // 같은 채널 멤버들에게 새 제출물 브로드캐스트
      try {
        await supabase.channel(`challenge-feed-${challenge.id}`)
          .send({ type: "broadcast", event: "new_submission", payload: { user_id: profile.id } });
      } catch { /* ignore */ }

      setMainUrl("");
      setMainTitle("");
      setMainComment("");
      setMainMessage(`인증 완료! +${pointsEarned}P`);
      setMainFlash(true);
      setShowForm(false);
      setTimeout(() => setMainFlash(false), 400);
      fireConfetti();
      await load();
    } catch (e) {
      setMainError(getErrorMessage(e));
    } finally {
      setMainSubmitting(false);
    }
  };

  /* ── Submit sub ── */

  const submitSubMission = async (mission: Mission) => {
    const file = subFiles[mission.id] ?? null;
    if (!file || !profile || !challenge || subSubmitting[mission.id]) return;
    setSubErrors(p => ({ ...p, [mission.id]: null }));
    setSubMessages(p => ({ ...p, [mission.id]: null }));
    setSubSubmitting(p => ({ ...p, [mission.id]: true }));
    try {
      const filePath = `${profile.id}/${Date.now()}`;
      const { error: upErr } = await supabase.storage.from("submissions").upload(filePath, file);
      if (upErr) throw upErr;

      const { data: { publicUrl } } = supabase.storage.from("submissions").getPublicUrl(filePath);
      const wn = getCurrentWeek(challenge.start_date);

      const { error: se } = await supabase.from("submissions").insert({
        user_id: profile.id,
        mission_id: mission.id,
        week_number: wn,
        challenge_id: challenge.id,
        reel_url: publicUrl,
        status: "pending",
      });
      if (se) throw se;

      setSubFiles(p => ({ ...p, [mission.id]: null }));
      setSubMessages(p => ({ ...p, [mission.id]: "인증 완료! 승인을 기다려주세요." }));
      setSubFlash(p => ({ ...p, [mission.id]: true }));
      setTimeout(() => setSubFlash(p => ({ ...p, [mission.id]: false })), 400);
      fireConfetti();
      await load();
    } catch (e) {
      setSubErrors(p => ({ ...p, [mission.id]: getErrorMessage(e) }));
    } finally {
      setSubSubmitting(p => ({ ...p, [mission.id]: false }));
    }
  };

  if (loading) {
    return (
      <div className="app-layout">
        <div className="app-body">
          <Sidebar activePage="mission" onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />
          <main className="main-content">
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {[80, 48, 300].map((h, i) => (
                <div key={i} className="card" style={{ height: `${h}px`, background: "var(--md-surface-2)" }} />
              ))}
            </div>
          </main>
        </div>
        <MobileTabBar activePage="mission" />
      </div>
    );
  }

  const mainSubmitDisabled = mainSubmitting || !mainUrl.trim() || weekMainCount >= 6;

  return (
    <div className="app-layout">
      <div className="app-body">
        <Sidebar activePage="mission" onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />

        <main className="main-content">
          <div className="page-header">
            <div className="page-header-inner">
              <div className="page-icon-box page-icon-box-purple">
                <i className="ti ti-player-play" />
              </div>
              <div className="page-title-group">
                <div className="page-title">미션 인증</div>
                <div className="page-subtitle">
                  {challenge?.title ?? "챌린지"}
                  <div className="page-subtitle-dot" />
                  이번 주 {currentWn}주차
                  <div className="page-subtitle-dot" />
                  {Math.min(weekMainCount, 2)}/2 완료
                </div>
              </div>
            </div>
          </div>

          {/* ── 이번 주 현황 ── */}
          {(() => {
            const DAY_LABELS = ["화", "수", "목", "금", "토", "일", "월"];
            const now = new Date();
            const tuesday = getWeekStart();
            const weekDays = Array.from({ length: 7 }, (_, i) => {
              const d = new Date(tuesday);
              d.setDate(tuesday.getDate() + i);
              return d;
            });
            const kstDate = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
            const todayStr = kstDate(now);
            const uploadedDates = new Set(
              mySubmissions
                .filter(s => s.mission_id === null && s.status !== "rejected")
                .map(s => kstDate(parseDbDate(s.created_at)))
            );
            return (
              <div className="card" style={{ marginBottom: "12px" }}>
                <div className="card-title">
                  <div className="card-title-bar" />
                  <i className="ti ti-flame" />
                  이번 주 현황
                </div>
                <div className="grid-2">
                  <div>
                    <div className="stat-number">
                      {weekMainCount}
                      <span style={{ fontSize: "13px", color: "var(--md-outline)" }}> / 1</span>
                    </div>
                    <div className="stat-label">이번 주 제출</div>
                  </div>
                  <div>
                    <div className="stat-number">
                      {weekPointsEarned}
                      <span style={{ fontSize: "13px", color: "var(--md-outline)" }}>P</span>
                    </div>
                    <div className="stat-label">획득 포인트</div>
                  </div>
                </div>

                <div style={{ height: "1px", background: "var(--md-outline-variant)", margin: "14px 0" }} />

                <div style={{ fontSize: "11px", color: "var(--md-outline)", marginBottom: "10px" }}>이번 주 업로드 현황</div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: "6px" }}>
                  {weekDays.map((d, i) => {
                    const dStr = kstDate(d);
                    const isToday = dStr === todayStr;
                    const uploaded = uploadedDates.has(dStr);
                    const todayMidnight = new Date(now); todayMidnight.setHours(0,0,0,0);
                    const isPast = d < todayMidnight;
                    return (
                      <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
                        <div style={{ fontSize: "10px", color: isToday ? "var(--md-primary)" : "var(--md-outline)", fontWeight: isToday ? 500 : 400 }}>
                          {DAY_LABELS[i]}
                        </div>
                        <div style={{
                          width: 34, height: 34, borderRadius: "50%",
                          display: "flex", alignItems: "center", justifyContent: "center",
                          fontSize: uploaded ? "14px" : isToday ? "10px" : "12px",
                          fontWeight: isToday ? 700 : 400,
                          ...(uploaded
                            ? { background: "#EAF3DE", border: "1.5px solid #97C459", color: "#3B6D11" }
                            : isToday
                            ? { background: "var(--md-primary)", color: "#fff" }
                            : isPast
                            ? { background: "var(--md-surface-2)", color: "var(--md-outline)" }
                            : { background: "var(--md-surface-2)", border: "1.5px dashed var(--md-outline-variant)", color: "var(--md-outline)" }),
                        }}>
                          {uploaded ? "✓" : isToday ? "오늘" : isPast ? "—" : "+"}
                        </div>
                        <div style={{ fontSize: "10px", color: isToday ? "var(--md-primary)" : "var(--md-outline)", fontWeight: isToday ? 500 : 400 }}>
                          {d.getMonth() + 1}/{d.getDate()}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div style={{ display: "flex", gap: "12px", marginTop: "12px", flexWrap: "wrap" }}>
                  {[
                    { dot: { background: "#97C459" }, label: "업로드 완료" },
                    { dot: { background: "var(--md-primary)" }, label: "오늘" },
                    { dot: { background: "transparent", border: "1.5px dashed var(--md-outline-variant)" }, label: "업로드 가능" },
                    { dot: { background: "var(--md-surface-2)", border: "1px solid var(--md-outline-variant)" }, label: "지난 날" },
                  ].map(({ dot, label }) => (
                    <div key={label} style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "11px", color: "var(--md-outline)" }}>
                      <div style={{ width: 8, height: 8, borderRadius: "50%", flexShrink: 0, ...dot }} />
                      {label}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* ── 탭 ── */}
          <div className="tab-bar" style={{ marginBottom: "12px" }}>
            <div className={`tab-item${missionTab === "main" ? " active" : ""}`} onClick={() => setMissionTab("main")}>
              메인 콘텐츠
            </div>
            <div className={`tab-item${missionTab === "sub" ? " active" : ""}`} onClick={() => setMissionTab("sub")}>
              서브미션
            </div>
          </div>

          {/* ── 메인 콘텐츠 탭 ── */}
          {missionTab === "main" && (
            <div
              className="card mission-highlight"
              style={{ transition: "background 0.3s", background: mainFlash ? "var(--md-success-container)" : undefined }}
            >

              {/* 미완료 */}
              {weekMainCount === 0 && (
                <>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "12px 0 16px" }}>
                    <span className="emoji-wobble">😴</span>
                    <div style={{ fontSize: 18, fontWeight: 800, color: "var(--md-on-surface)" }}>이번 주 아직 미완료</div>
                    <div style={{ fontSize: 13, color: "var(--md-outline)" }}>1·2번째 업로드 각 +60P</div>
                  </div>
                  <div className="form-group">
                    <label className="form-label">콘텐츠 제목</label>
                    <div style={{ position: "relative" }}>
                      <input
                        className="form-input"
                        placeholder="콘텐츠 제목"
                        maxLength={30}
                        value={mainTitle}
                        onChange={e => setMainTitle(e.target.value)}
                      />
                      <div style={{ textAlign: "right", fontSize: 11, color: "var(--md-outline)", marginTop: 3 }}>
                        {mainTitle.length}/30
                      </div>
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label">오늘의 이야기 (선택)</label>
                    <textarea
                      className="form-input"
                      rows={5}
                      style={{ resize: "vertical", minHeight: 100, lineHeight: 1.7 }}
                      placeholder={"오늘의 콘텐츠를 만들면서 느낀 것, 배운 것, 힘들었던 것\n뭐든 자유롭게 적어보세요 ✍️"}
                      value={mainComment}
                      onChange={e => setMainComment(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">콘텐츠 URL</label>
                    <input
                      className="form-input"
                      placeholder="콘텐츠 URL을 입력해주세요"
                      value={mainUrl}
                      onChange={e => setMainUrl(e.target.value)}
                    />
                  </div>
                  <div style={{ background: "#F5F4FF", borderRadius: 10, padding: "10px 12px", marginBottom: 4, fontSize: 11, color: "#6B6990", lineHeight: 1.7 }}>
                    <div style={{ fontWeight: 700, color: "#534AB7", marginBottom: 3 }}>📋 인증 규칙</div>
                    <div>• <b>당일</b> 인스타그램에 업로드한 콘텐츠만 인정돼요</div>
                    <div>• 마감: 매주 <b>월요일 23:59</b>까지</div>
                    <div>• 이전에 인증한 릴스는 <b>재제출 불가</b>해요</div>
                  </div>
                  {mainMessage && <p className="msg-ok" style={{ animation: "fadeIn 0.3s" }}>{mainMessage}</p>}
                  {mainError && <p className="msg-err">{mainError}</p>}
                  <button
                    className="btn-mission"
                    onClick={submitMain}
                    disabled={mainSubmitDisabled}
                    style={{ opacity: mainSubmitDisabled ? 0.5 : 1, cursor: mainSubmitDisabled ? "not-allowed" : "pointer" }}
                  >
                    ▶ 인증하러 가기 (+60P)
                  </button>
                </>
              )}

              {/* 완료 + 추가가능 */}
              {weekMainCount >= 1 && weekMainCount < 6 && (
                <>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "12px 0 16px" }}>
                    <span className="emoji-wobble">{weekMainCount === 1 ? "💪" : "🎉"}</span>
                    <div style={{ fontSize: 18, fontWeight: 800, color: weekMainCount === 1 ? "var(--md-on-surface)" : "var(--md-success)" }}>
                      {weekMainCount === 1 ? "하나 더 올리면 완료!" : "이번 주 완료!"}
                    </div>
                    <div style={{ fontSize: 13, color: "var(--md-outline)" }}>{weekMainCount}회 제출 완료</div>
                  </div>
                  <div style={{ background: "var(--md-primary-container)", borderRadius: 12, padding: 12, marginBottom: 14 }}>
                    <div style={{ fontSize: 12, color: "var(--md-primary)", marginBottom: 10, textAlign: "center" }}>
                      {weekMainCount < 2 ? "2번째도 +60P · 3~6회 +20P" : "3~6회 추가 업로드 시 회당 +20P"}
                    </div>
                    <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
                      {Array.from({ length: 5 }, (_, i) => (
                        <div key={i} style={{
                          width: 28, height: 8, borderRadius: 4,
                          background: i < weekMainCount - 1 ? "var(--md-primary)" : "#DDD8FF",
                          transition: "background 0.3s ease",
                        }} />
                      ))}
                    </div>
                  </div>
                  {showForm && (
                    <>
                      <div className="form-group">
                        <label className="form-label">콘텐츠 제목</label>
                        <div style={{ position: "relative" }}>
                          <input
                            className="form-input"
                            placeholder="콘텐츠 제목"
                            maxLength={30}
                            value={mainTitle}
                            onChange={e => setMainTitle(e.target.value)}
                          />
                          <div style={{ textAlign: "right", fontSize: 11, color: "var(--md-outline)", marginTop: 3 }}>
                            {mainTitle.length}/30
                          </div>
                        </div>
                      </div>
                      <div className="form-group">
                        <label className="form-label">오늘의 이야기 (선택)</label>
                        <textarea
                          className="form-input"
                          rows={5}
                          style={{ resize: "vertical", minHeight: 100, lineHeight: 1.7 }}
                          placeholder={"오늘의 콘텐츠를 만들면서 느낀 것, 배운 것, 힘들었던 것\n뭐든 자유롭게 적어보세요 ✍️"}
                          value={mainComment}
                          onChange={e => setMainComment(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label">콘텐츠 URL</label>
                        <input
                          className="form-input"
                          placeholder="콘텐츠 URL을 입력해주세요"
                          value={mainUrl}
                          onChange={e => setMainUrl(e.target.value)}
                        />
                      </div>
                      <div style={{ background: "#F5F4FF", borderRadius: 10, padding: "10px 12px", marginBottom: 4, fontSize: 11, color: "#6B6990", lineHeight: 1.7 }}>
                        <div style={{ fontWeight: 700, color: "#534AB7", marginBottom: 3 }}>📋 인증 규칙</div>
                        <div>• <b>당일</b> 인스타그램에 업로드한 콘텐츠만 인정돼요</div>
                        <div>• 마감: 매주 <b>월요일 23:59</b>까지</div>
                        <div>• 이전에 인증한 릴스는 <b>재제출 불가</b>해요</div>
                      </div>
                      {mainMessage && <p className="msg-ok" style={{ animation: "fadeIn 0.3s" }}>{mainMessage}</p>}
                      {mainError && <p className="msg-err">{mainError}</p>}
                      <button
                        className="btn-primary"
                        onClick={submitMain}
                        disabled={mainSubmitDisabled}
                        style={{ opacity: mainSubmitDisabled ? 0.5 : 1, cursor: mainSubmitDisabled ? "not-allowed" : "pointer" }}
                      >
                        {mainSubmitting ? "처리 중..." : `인증하기 (${weekMainCount < 2 ? "+60P" : "+20P"})`}
                      </button>
                    </>
                  )}
                  {!showForm && (
                    <button className="btn-secondary" onClick={() => setShowForm(true)}>
                      + 추가로 올리기 ({weekMainCount < 2 ? "+60P" : "+20P"})
                    </button>
                  )}
                </>
              )}

              {/* 최대 달성 */}
              {weekMainCount >= 6 && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "12px 0 16px" }}>
                  <span className="emoji-wobble">🏆</span>
                  <div style={{ fontSize: 18, fontWeight: 800, color: "var(--md-on-surface)" }}>이번 주 최대 달성!</div>
                  <div style={{ fontSize: 13, color: "var(--md-outline)" }}>6회 완료 · 최대 포인트 획득</div>
                </div>
              )}

            </div>
          )}

          {/* ── 서브미션 탭 ── */}
          {missionTab === "sub" && (
            <div>
              {subMissions.length === 0 ? (
                <div className="card">
                  <p style={{ fontSize: "13px", color: "var(--md-outline)" }}>등록된 서브미션이 없습니다.</p>
                </div>
              ) : subMissions.map((m, idx) => {
                const accent      = getAccent(idx);
                const maxCount    = getMaxCount(m.title);
                const weekCount   = getSubWeekCount(m.id);
                const todayDone   = isTodayDone(m.id);
                const file        = subFiles[m.id] ?? null;
                const isSubmitting = subSubmitting[m.id] ?? false;
                const msg         = subMessages[m.id] ?? null;
                const err         = subErrors[m.id] ?? null;
                const flash       = subFlash[m.id] ?? false;
                const btnDisabled = !file || isSubmitting;

                return (
                  <div
                    key={m.id}
                    style={{
                      background: flash ? "var(--md-success-container)" : "var(--md-surface)",
                      borderRadius: "var(--md-shape-md)",
                      marginBottom: 10,
                      overflow: "hidden",
                      boxShadow: "var(--md-elevation-2)",
                      transition: "background 0.3s",
                    }}
                  >
                    {/* 상단 액센트 바 */}
                    <div style={{ height: 3, background: accent.color }} />

                    {/* 카드 바디 */}
                    <div style={{ padding: 16 }}>

                      {/* 제목 + 포인트 pill */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6, gap: 8 }}>
                        <div style={{ fontSize: 15, fontWeight: 500, color: "var(--md-on-surface)" }}>{m.title}</div>
                        <div style={{
                          background: accent.bg, color: accent.text,
                          borderRadius: 20, padding: "3px 10px",
                          fontSize: 11, fontWeight: 600, flexShrink: 0,
                        }}>
                          {m.points}P · 주 {maxCount}회
                        </div>
                      </div>

                      {/* 설명 */}
                      <p style={{ fontSize: 12, color: "var(--md-on-surface-variant)", marginBottom: 10, margin: "0 0 10px" }}>
                        {m.description}
                      </p>

                      {/* 진행 바 */}
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                        <div style={{ flex: 1, height: 6, borderRadius: 3, background: "var(--md-surface-2)", overflow: "hidden" }}>
                          <div style={{
                            height: "100%", borderRadius: 2, background: accent.color,
                            width: `${Math.min((weekCount / maxCount) * 100, 100)}%`,
                            transition: "width 0.3s",
                          }} />
                        </div>
                        <span style={{ fontSize: 11, color: "var(--md-outline)", flexShrink: 0 }}>
                          {weekCount}/{maxCount}회 완료
                        </span>
                      </div>

                      {/* 오늘 완료 / 미인증 */}
                      {todayDone ? (
                        <>
                          <div style={{
                            background: "var(--md-success-container)",
                            borderRadius: 8, padding: "10px 12px", marginBottom: 10,
                            display: "flex", alignItems: "center", gap: 8,
                            fontSize: 12, color: "var(--md-success)",
                          }}>
                            <i className="ti ti-check" style={{ fontSize: 16 }} />
                            오늘 이미 인증했어요
                          </div>
                          <button
                            className="btn-secondary"
                            disabled
                            style={{ opacity: 0.5, cursor: "not-allowed" }}
                          >
                            오늘 완료
                          </button>
                        </>
                      ) : (
                        <>
                          <label style={{
                            display: "flex", alignItems: "center", gap: 10,
                            padding: "10px 14px",
                            border: "1.5px dashed var(--md-outline-variant)",
                            borderRadius: "var(--md-shape-sm)",
                            background: "var(--md-surface-1)",
                            fontSize: 13,
                            color: file ? "var(--md-on-surface)" : "var(--md-outline)",
                            cursor: "pointer",
                            marginBottom: 10,
                          }}>
                            <i className="ti ti-upload" style={{ fontSize: 16, flexShrink: 0 }} />
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {file ? file.name : "인증 이미지 첨부"}
                            </span>
                            <input
                              type="file"
                              accept="*/*"
                              style={{ display: "none" }}
                              onChange={e => setSubFiles(p => ({ ...p, [m.id]: e.target.files?.[0] ?? null }))}
                            />
                          </label>
                          {msg && <p className="msg-ok" style={{ animation: "fadeIn 0.3s", marginBottom: 8 }}>{msg}</p>}
                          {err && <p className="msg-err" style={{ marginBottom: 8 }}>{err}</p>}
                          <button
                            className="btn-primary"
                            onClick={() => submitSubMission(m)}
                            disabled={btnDisabled}
                            style={{ opacity: btnDisabled ? 0.5 : 1, cursor: btnDisabled ? "not-allowed" : "pointer" }}
                          >
                            {isSubmitting ? "업로드 중..." : "인증하기"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

        </main>
      </div>
      <MobileTabBar activePage="mission" username={profile?.username} />
      <CreditModal
        isOpen={creditModalOpen}
        onClose={() => setCreditModalOpen(false)}
        creditCount={creditModalData?.creditCount ?? 0}
        userId={creditModalData?.userId ?? ""}
        mySubmissions={creditModalData?.mySubs ?? []}
        onSuccess={() => {
          setCreditModalData(d => d ? { ...d, creditCount: Math.max(0, d.creditCount - 1) } : d);
          window.dispatchEvent(new Event("profile-updated"));
          setCreditModalOpen(false);
        }}
      />
    </div>
  );
}
