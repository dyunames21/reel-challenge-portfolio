"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import MobileTabBar from "@/components/MobileTabBar";
import { supabase } from "@/utils/supabase/client";
import { parseDbDate, getConsultingWindow, type ConsultingWindow } from "@/lib/utils";

const QUESTIONS = [
  "인스타그램 아이디 (예: my_account)",
  "인스타그램을 운영한 기간을 알려주세요.",
  "인스타그램을 운영하는 목적은 무엇인가요? (ex. 수익화, 자아표출, 브랜딩, 제품 판매 등)",
  "현재 인스타그램 운영 중 가장 고민이 되는 부분은 무엇인가요?",
  "앞으로 1년 후 내 계정의 모습을 그려봤을 때, 이 계정처럼 되고 싶다 하는 계정이 있나요?",
];

const CAPACITY = 15;
// 계정 상담은 전체 챌린지 주차와 별개로 3주차까지만 진행됨
const CONSULTING_MAX_WEEK = 3;

type MyProfile = {
  id: string;
  username: string;
  character_emoji: string | null;
  login_id: string;
  role: string | null;
};

type MyRequest = {
  id: string;
  created_at: string;
  status: string | null;
  instagram_id: string | null;
  q1: string | null;
  q2: string | null;
  q3: string | null;
  q4: string | null;
};

function formatMD(d: Date) {
  return d.toLocaleDateString("ko-KR", { month: "long", day: "numeric", timeZone: "Asia/Seoul" });
}

function MyAnswers({ values }: { values: string[] }) {
  return (
    <div style={{ marginTop: 20, textAlign: "left", borderTop: "1px solid var(--md-outline-variant)", paddingTop: 16 }}>
      {QUESTIONS.map((q, i) => (
        <div key={i} style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--md-outline)", marginBottom: 4, lineHeight: 1.5 }}>
            Q{i + 1}. {q}
          </div>
          <div style={{ fontSize: 13, color: "var(--md-on-surface)", whiteSpace: "pre-wrap", lineHeight: 1.6 }}>
            {values[i] || "-"}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ConsultingPage() {
  const router = useRouter();
  const [myProfile, setMyProfile] = useState<MyProfile | null>(null);
  const [myRequest, setMyRequest] = useState<MyRequest | null>(null);
  const [window_, setWindow_] = useState<ConsultingWindow | null>(null);
  const [myRequestWindow, setMyRequestWindow] = useState<ConsultingWindow | null>(null);
  const [spotsTaken, setSpotsTaken] = useState(0);
  const [answers, setAnswers] = useState(["", "", "", "", ""]);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }

      const { data: prof } = await supabase
        .from("profiles").select("id, username, character_emoji, login_id, role, applied_challenge_id").eq("id", user.id).single();

      const appliedId = (prof as { applied_challenge_id: string | null } | null)?.applied_challenge_id;
      const { data: challenge } = appliedId
        ? await supabase.from("challenges").select("id, start_date").eq("id", appliedId).maybeSingle()
        : await supabase.from("challenges").select("id, start_date").eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle();

      const challengeStartDate = (challenge as { start_date: string } | null)?.start_date ?? new Date().toISOString();
      const win = getConsultingWindow(challengeStartDate);
      setWindow_(win);

      // 다른 사람 신청서는 RLS로 안 보이므로, 정원 계산은 개수만 돌려주는 RPC로 센다
      const [{ data: count }, { data: existing }] = await Promise.all([
        supabase.rpc("consulting_count_since", { since: win.capacityWindowStart.toISOString() }),
        // 신청은 전체 기간 통틀어 1인당 한 번만 가능 — 기간 제한 없이 가장 최근 신청 1건을 확인
        supabase.from("consulting_posts").select("id, created_at, status, instagram_id, q1, q2, q3, q4")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);

      setSpotsTaken(count ?? 0);
      setMyProfile(prof as MyProfile);
      if (existing) {
        setMyRequest(existing as MyRequest);
        // 본인이 신청한 시점 기준으로 해당 회차(주차/세션 날짜)를 계산해서 보여줌
        setMyRequestWindow(getConsultingWindow(challengeStartDate, parseDbDate((existing as MyRequest).created_at).getTime()));
      }
      setLoading(false);
    };
    load();
  }, [router]);

  const isFull = spotsTaken >= CAPACITY;

  const handleSubmit = async () => {
    if (!myProfile) return;
    if (answers.some(a => !a.trim())) { setFormError("모든 질문에 답해주세요."); return; }
    setSubmitting(true);
    setFormError(null);
    try {
      const { error } = await supabase.from("consulting_posts").insert({
        user_id: myProfile.id,
        instagram_id: answers[0].trim(),
        q1: answers[1].trim(),
        q2: answers[2].trim(),
        q3: answers[3].trim(),
        q4: answers[4].trim(),
        is_private: true,
      });
      if (error) throw error;

      const adminId = process.env.NEXT_PUBLIC_ADMIN_USER_ID;
      if (adminId) {
        await supabase.from("notifications").insert({
          user_id: adminId,
          type: "new_consulting",
          sender_name: myProfile.username,
          is_read: false,
        }).then(() => {});
        fetch("/api/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_id: adminId,
            title: `${myProfile.username}님이 줌 상담을 신청했어요 🎥`,
            body: answers[3].slice(0, 60),
            url: "/admin",
          }),
        }).catch(() => {});
      }

      setSubmitted(true);
      setSpotsTaken(p => p + 1);
      showToast("상담 신청이 완료됐어요! 곧 연락드릴게요 💜");
    } catch {
      setFormError("제출에 실패했습니다. 다시 시도해주세요.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !window_) return (
    <div className="app-layout">
      <div className="app-body">
        <Sidebar activePage="consulting" />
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
        <Sidebar activePage="consulting" />

        <div className="main-content">
          <div className="page-header" />

          {/* 이미 신청한 적이 있으면(전체 기간 통틀어 1인 1회) 오픈/마감 상태와 무관하게 항상 우선 표시 */}
          {myRequest && !submitted ? (
            <div className="card" style={{ textAlign: "center", padding: "32px 20px" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>🎥</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: "var(--md-primary)", marginBottom: 8 }}>
                상담 신청 완료!
              </div>
              <div style={{ fontSize: 13, color: "var(--md-outline)", lineHeight: 1.7 }}>
                {parseDbDate(myRequest.created_at).toLocaleDateString("ko-KR", { month: "long", day: "numeric", timeZone: "Asia/Seoul" })}에 신청하셨어요.<br />
                {myRequestWindow?.weekNumber}주차 · {myRequestWindow ? formatMD(myRequestWindow.sessionDate) : ""}(금) 22시 줌 세션에서 피드백이 진행돼요 💜
              </div>
              <MyAnswers values={[myRequest.instagram_id ?? "", myRequest.q1 ?? "", myRequest.q2 ?? "", myRequest.q3 ?? "", myRequest.q4 ?? ""]} />
            </div>
          ) : submitted ? (
            <div className="card" style={{ textAlign: "center", padding: "32px 20px" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>✅</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: "var(--md-primary)", marginBottom: 8 }}>신청 완료!</div>
              <div style={{ fontSize: 13, color: "var(--md-outline)", lineHeight: 1.7 }}>
                {formatMD(window_.sessionDate)}(금) 22시 줌 세션에서 피드백이 진행돼요 💜
              </div>
              <MyAnswers values={answers} />
            </div>
          ) : window_.weekNumber > CONSULTING_MAX_WEEK ? (
            <div className="card" style={{ textAlign: "center", padding: "32px 20px" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>🎥</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: "var(--md-on-surface)", marginBottom: 8 }}>
                계정 상담 신청이 종료됐어요
              </div>
              <div style={{ fontSize: 13, color: "var(--md-outline)", lineHeight: 1.7 }}>
                계정 상담은 {CONSULTING_MAX_WEEK}주차까지 진행됐어요.
              </div>
            </div>
          ) : !window_.isOpen ? (
            <div className="card" style={{ textAlign: "center", padding: "32px 20px" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>🔒</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: "var(--md-on-surface)", marginBottom: 8 }}>
                이번 주 신청이 마감됐어요
              </div>
              <div style={{ fontSize: 13, color: "var(--md-outline)", lineHeight: 1.7 }}>
                다음 신청은 {formatMD(window_.nextOpenDate)}(금) 23시부터 다시 열려요.
              </div>
            </div>
          ) : (
            <div className="card">
              <div style={{ marginBottom: 16, background: "linear-gradient(135deg,#F4F3FF,#EDE9FF)", borderRadius: 12, padding: "16px 18px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: "var(--md-primary)" }}>
                    🎥 {window_.weekNumber}주차 계정 상담 신청소
                  </div>
                  <div style={{
                    fontSize: 11, fontWeight: 700, borderRadius: 20, padding: "2px 10px",
                    background: isFull ? "#FBEAE8" : "#fff", color: isFull ? "#A62A22" : "var(--md-primary)",
                  }}>
                    {isFull ? "마감" : `${spotsTaken}/${CAPACITY}명 신청`}
                  </div>
                </div>
                <div style={{ fontSize: 12, color: "#6B6990", lineHeight: 1.8 }}>
                  <b>{formatMD(window_.deadlineDate)}(수) 23시 59분</b>까지 신청 가능합니다.<br />
                  계정상담은 <b>{formatMD(window_.sessionDate)}(금) 22시</b> 줌 라이브로 진행됩니다. 계정 상담 시 마이크를 켜고 실시간으로 대화를 진행합니다 (*참여 필수)<br /><br />
                  {(() => {
                    const futureWeeks = [window_.weekNumber + 1, window_.weekNumber + 2].filter(w => w <= CONSULTING_MAX_WEEK);
                    if (futureWeeks.length === 0) return null;
                    return <>{window_.weekNumber}주차에 참여 못 하셨거나 일정이 맞지 않으시면 {futureWeeks.map(w => `${w}주차`).join(", ")}에 참여해주세요.<br /><br /></>;
                  })()}
                  계정상담소 일정은 많은 분들과의 약속입니다. 반드시 엄수해주세요.
                </div>
              </div>

              {isFull ? (
                <div style={{ textAlign: "center", padding: "20px 0", color: "var(--md-outline)", fontSize: 13 }}>
                  이번 주 정원 {CAPACITY}명이 모두 마감됐어요.
                  {window_.weekNumber < CONSULTING_MAX_WEEK ? " 다음 주차에 다시 신청해주세요 🙏" : ""}
                </div>
              ) : (
                <>
                  {QUESTIONS.map((q, i) => (
                    <div key={i} style={{ marginBottom: 18 }}>
                      <label style={{ fontSize: 13, fontWeight: 700, color: "var(--md-on-surface)", display: "block", marginBottom: 6, lineHeight: 1.5 }}>
                        <span style={{ color: "var(--md-primary)", marginRight: 4 }}>Q{i + 1}.</span>{q}
                      </label>
                      <textarea
                        className="form-input"
                        rows={i === 0 ? 1 : i === 3 ? 4 : 2}
                        style={{ resize: "vertical", lineHeight: 1.65, minHeight: i === 0 ? 40 : i === 3 ? 90 : 56 }}
                        value={answers[i]}
                        onChange={e => setAnswers(prev => prev.map((a, j) => j === i ? e.target.value : a))}
                        placeholder={i === 0 ? "@ 없이 아이디만 입력해주세요" : "자유롭게 작성해주세요"}
                      />
                    </div>
                  ))}

                  {formError && <p style={{ fontSize: 12, color: "#E53935", marginBottom: 10 }}>{formError}</p>}

                  <button
                    onClick={handleSubmit}
                    disabled={submitting || answers.some(a => !a.trim())}
                    style={{
                      width: "100%", padding: "13px", borderRadius: 12,
                      background: "var(--md-primary)", color: "#fff",
                      fontSize: 14, fontWeight: 700, border: "none",
                      cursor: (submitting || answers.some(a => !a.trim())) ? "not-allowed" : "pointer",
                      opacity: (submitting || answers.some(a => !a.trim())) ? 0.5 : 1,
                    }}
                  >
                    {submitting ? "신청 중..." : "계정 피드백 신청하기"}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {toast && (
        <div style={{ position: "fixed", bottom: 90, left: "50%", transform: "translateX(-50%)", background: "#222", color: "#fff", borderRadius: 10, padding: "10px 18px", fontSize: 13, fontWeight: 600, zIndex: 300, whiteSpace: "nowrap" }}>
          {toast}
        </div>
      )}

      <MobileTabBar handle={myProfile?.login_id} />
    </div>
  );
}
