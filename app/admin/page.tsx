"use client";

import React, { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/utils/supabase/client";
import { getErrorMessage } from "@/lib/errorMessage";
import { parseDbDate } from "@/lib/utils";
import { addPoints, addCredits } from "@/lib/points";
import EmojiAvatar from "@/components/EmojiAvatar";

type Challenge = {
  id: string;
  title: string;
  cohort: number | null;
  description: string | null;
  start_date: string;
  end_date: string;
  is_active: boolean;
  show_result: boolean;
};

type Applicant = {
  id: string;
  username: string;
  instagram_handle: string;
  login_id: string | null;
  approval_status: "pending" | "approved" | "rejected";
  applied_challenge_id: string | null;
  created_at: string | null;
};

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

type Submission = {
  id: string;
  user_id: string;
  mission_id: string | null;
  challenge_id: string | null;
  reel_url: string;
  comment: string | null;
  created_at: string;
  status: string | null;
  rejected_reason: string | null;
  points_earned: number;
  week_number: number;
  profiles?: { username: string; instagram_handle: string } | null;
  missions?: { title: string; points: number; week_number: number } | null;
};

type Tab = "applicants" | "challenges" | "submissions" | "missions" | "announcements" | "feedback_requests" | "lectures";
type ApplicantFilter = "all" | "pending" | "approved" | "rejected";
type SubStatusFilter = "all" | "pending" | "approved" | "rejected";
type FbReqFilter = "all" | "pending" | "accepted" | "rejected";

type FeedbackRequest = {
  id: string;
  status: "pending" | "accepted" | "rejected";
  created_at: string;
  user_id: string;
  submission_id: string;
  profiles: { username: string; character_emoji: string | null; instagram_handle: string } | null;
  submissions: { id: string; reel_url: string; title: string | null; week_number: number | null } | null;
};

type Announcement = {
  id: string;
  title: string;
  link_url: string | null;
  link_label: string | null;
  is_pinned: boolean;
  created_at: string;
};

type Lecture = {
  id: string;
  week_number: number | null;
  title: string;
  description: string | null;
  youtube_url: string | null;
  is_active: boolean;
  requires_approval: boolean;
};

type LectureAccessRequest = {
  id: string;
  lecture_id: string;
  user_id: string;
  status: "pending" | "approved" | "rejected";
  depositor_name: string;
  instagram_handle: string | null;
  rejected_reason: string | null;
  created_at: string;
  profiles?: { username: string; instagram_handle: string } | null;
};

type Material = {
  id: string;
  title: string;
  description: string | null;
  file_url: string;
  created_at: string;
};

const TAB_LABELS: { key: Tab; label: string }[] = [
  { key: "applicants", label: "가입 신청 관리" },
  { key: "challenges", label: "챌린지 관리" },
  { key: "submissions", label: "제출 관리" },
  { key: "missions", label: "미션 관리" },
  { key: "announcements", label: "공지사항 관리" },
  { key: "feedback_requests", label: "피드백 요청" },
  { key: "lectures", label: "강의 관리" },
];

const ActionBtn = ({ label, onClick, color, disabled }: { label: string; onClick: () => void; color?: string; disabled?: boolean }) => (
  <button onClick={onClick} disabled={disabled} style={{
    fontSize: "11px", padding: "4px 10px",
    background: color ? `${color}18` : "var(--md-surface-2)",
    color: color ?? "var(--md-on-surface-variant)",
    border: `1px solid ${color ?? "var(--md-outline-variant)"}`,
    borderRadius: "var(--md-shape-xs)",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
    fontWeight: 600,
  }}>
    {label}
  </button>
);

export default function AdminPage() {
  const router = useRouter();

  const [tab, setTab] = useState<Tab>("applicants");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [activeChallengeId, setActiveChallengeId] = useState("");
  const [challengeMemberCounts, setChallengeMemberCounts] = useState<Record<string, number>>({});

  // Tab 1
  const [applicants, setApplicants] = useState<Applicant[]>([]);
  const [applicantFilter, setApplicantFilter] = useState<ApplicantFilter>("pending");
  const [applicantCohortFilter, setApplicantCohortFilter] = useState<string>("all");
  const [rejectOpenApp, setRejectOpenApp] = useState<Record<string, boolean>>({});
  const [rejectReasonApp, setRejectReasonApp] = useState<Record<string, string>>({});
  const [moveOpenApp, setMoveOpenApp] = useState<Record<string, boolean>>({});
  const [moveTargetApp, setMoveTargetApp] = useState<Record<string, string>>({});
  const [moveResetApp, setMoveResetApp] = useState<Record<string, boolean>>({});
  const [resetConfirmApp, setResetConfirmApp] = useState<Record<string, boolean>>({});
  const [pwOpenApp, setPwOpenApp] = useState<Record<string, boolean>>({});
  const [pwValueApp, setPwValueApp] = useState<Record<string, string>>({});

  // Tab 2
  const [newChTitle, setNewChTitle] = useState("");
  const [newChCohort, setNewChCohort] = useState("");
  const [newChDesc, setNewChDesc] = useState("");
  const [newChStart, setNewChStart] = useState("");
  const [newChEnd, setNewChEnd] = useState("");
  const [newChActive, setNewChActive] = useState(true);

  // Tab 3
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [subStatusFilter, setSubStatusFilter] = useState<SubStatusFilter>("all");
  const [subWeekFilter, setSubWeekFilter] = useState("all");
  const [rejectOpen, setRejectOpen] = useState<Record<string, boolean>>({});
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [processingSubId, setProcessingSubId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Tab 4
  const [missions, setMissions] = useState<Mission[]>([]);
  const [newMTitle, setNewMTitle] = useState("");
  const [newMDesc, setNewMDesc] = useState("");
  const [newMPoints, setNewMPoints] = useState("");
  const [newMType, setNewMType] = useState<"weekly" | "sub">("weekly");
  const [newMWeek, setNewMWeek] = useState("");
  const [newMDeadline, setNewMDeadline] = useState("");

  // Tab 5
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  // Tab 6
  const [feedbackRequests, setFeedbackRequests] = useState<FeedbackRequest[]>([]);
  const [fbReqFilter, setFbReqFilter] = useState<FbReqFilter>("all");

  // Tab 7 — 강의 자료실 관리
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [lectureExpandedId, setLectureExpandedId] = useState<string | null>(null);
  const [newLecTitle, setNewLecTitle] = useState("");
  const [newLecWeek, setNewLecWeek] = useState("");
  const [newLecYoutube, setNewLecYoutube] = useState("");
  const [newLecDesc, setNewLecDesc] = useState("");
  const [newLecRequiresApproval, setNewLecRequiresApproval] = useState(false);
  const [lectureRequests, setLectureRequests] = useState<Record<string, LectureAccessRequest[]>>({});
  const [lecReqRejectOpen, setLecReqRejectOpen] = useState<Record<string, boolean>>({});
  const [lecReqRejectReason, setLecReqRejectReason] = useState<Record<string, string>>({});
  const [materials, setMaterials] = useState<Material[]>([]);
  const [newMatTitle, setNewMatTitle] = useState("");
  const [newMatDesc, setNewMatDesc] = useState("");
  const [newMatFile, setNewMatFile] = useState<File | null>(null);
  const [matUploading, setMatUploading] = useState(false);
  const [newAnnTitle, setNewAnnTitle] = useState("");
  const [newAnnContent, setNewAnnContent] = useState("");
  const [newAnnChallengeId, setNewAnnChallengeId] = useState("__all__");
  const [newAnnLinkUrl, setNewAnnLinkUrl] = useState("");
  const [newAnnLinkLabel, setNewAnnLinkLabel] = useState("바로가기");
  const [newAnnPinned, setNewAnnPinned] = useState(false);

  useEffect(() => {
    if (!message && !error) return;
    const t = setTimeout(() => { setMessage(null); setError(null); }, 3000);
    return () => clearTimeout(t);
  }, [message, error]);

  const loadSubmissions = async (challengeId: string) => {
    const { data } = await supabase
      .from("submissions")
      .select("id, user_id, mission_id, challenge_id, reel_url, comment, created_at, status, rejected_reason, points_earned, week_number, profiles(username, instagram_handle), missions(title, points, week_number)")
      .eq("challenge_id", challengeId)
      .order("created_at", { ascending: false })
      .limit(200);
    setSubmissions((data as unknown as Submission[]) ?? []);
  };

  const loadMissions = async (challengeId: string) => {
    const { data } = await supabase
      .from("missions")
      .select("id, title, description, points, mission_type, week_number, is_active, deadline, challenge_id")
      .eq("challenge_id", challengeId)
      .order("week_number")
      .limit(50);
    setMissions((data as Mission[]) ?? []);
  };

  useEffect(() => {
    const load = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
        if (!me || me.role !== "admin") return;

        const [{ data: chals }, { data: apps }, { data: memberRows }] = await Promise.all([
          supabase.from("challenges")
            .select("id, title, cohort, description, start_date, end_date, is_active, show_result, created_at")
            .order("created_at", { ascending: false })
            .limit(20),
          supabase.from("profiles")
            .select("id, username, instagram_handle, login_id, approval_status, applied_challenge_id, created_at")
            .order("created_at", { ascending: false })
            .limit(500),
          supabase.from("challenge_members")
            .select("challenge_id")
            .limit(500),
        ]);

        const chalList = (chals as Challenge[]) ?? [];
        setChallenges(chalList);
        setApplicants((apps as Applicant[]) ?? []);

        const counts: Record<string, number> = {};
        ((memberRows as { challenge_id: string }[]) ?? []).forEach(m => {
          counts[m.challenge_id] = (counts[m.challenge_id] ?? 0) + 1;
        });
        setChallengeMemberCounts(counts);

        const active = chalList.find(c => c.is_active);
        const defaultId = active?.id ?? chalList[0]?.id ?? "";
        setActiveChallengeId(defaultId);
      } catch (e) {
        setError(getErrorMessage(e));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [router]);

  const loadFeedbackRequests = async () => {
    const { data } = await supabase
      .from("feedback_requests")
      .select(`
        id, status, created_at, user_id, submission_id,
        profiles!feedback_requests_user_id_fkey(username, character_emoji, instagram_handle),
        submissions(id, reel_url, title, week_number)
      `)
      .order("created_at", { ascending: false })
      .limit(100);
    setFeedbackRequests((data as unknown as FeedbackRequest[]) ?? []);
  };

  const loadAnnouncements = async (challengeId: string) => {
    const { data } = await supabase
      .from("announcements")
      .select("id, title, content, link_url, link_label, is_pinned, created_at")
      .or(`challenge_id.eq.${challengeId},challenge_id.is.null`)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false });
    setAnnouncements((data as Announcement[]) ?? []);
  };

  const loadLectures = async (challengeId: string) => {
    const { data } = await supabase
      .from("lectures")
      .select("id, week_number, title, description, youtube_url, is_active, requires_approval")
      .eq("challenge_id", challengeId)
      .order("week_number", { ascending: false });
    const lecs = (data as Lecture[]) ?? [];
    setLectures(lecs);
    await loadLectureRequests(lecs.filter(l => l.requires_approval).map(l => l.id));
  };

  const loadLectureRequests = async (lectureIds: string[]) => {
    if (lectureIds.length === 0) { setLectureRequests({}); return; }
    const { data } = await supabase
      .from("lecture_access_requests")
      .select("id, lecture_id, user_id, status, depositor_name, instagram_handle, rejected_reason, created_at, profiles(username, instagram_handle)")
      .in("lecture_id", lectureIds)
      .order("created_at", { ascending: false });
    const grouped: Record<string, LectureAccessRequest[]> = {};
    ((data ?? []) as unknown as LectureAccessRequest[]).forEach(r => {
      (grouped[r.lecture_id] ??= []).push(r);
    });
    setLectureRequests(grouped);
  };

  const handleApproveLectureAccess = async (req: LectureAccessRequest) => {
    const { error } = await supabase.from("lecture_access_requests")
      .update({ status: "approved", reviewed_at: new Date().toISOString() }).eq("id", req.id);
    if (error) { setError(getErrorMessage(error)); return; }
    setLectureRequests(prev => ({
      ...prev,
      [req.lecture_id]: (prev[req.lecture_id] ?? []).map(r => r.id === req.id ? { ...r, status: "approved" } : r),
    }));
    setMessage("강의 열람을 승인했어요");
    try {
      await supabase.from("notifications").insert({
        user_id: req.user_id, type: "lecture_access_approved", sender_name: "타미", is_read: false,
      });
      fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: req.user_id, title: "강의 시청이 승인됐어요! 🎉", body: "강의자료실에서 바로 확인해보세요.", url: "/lectures" }),
      }).catch(() => {});
    } catch { /* ignore */ }
  };

  const handleRejectLectureAccess = async (req: LectureAccessRequest) => {
    const reason = lecReqRejectReason[req.id] ?? "";
    if (!reason.trim()) { setError("거절 사유를 입력해주세요."); return; }
    const { error } = await supabase.from("lecture_access_requests")
      .update({ status: "rejected", rejected_reason: reason, reviewed_at: new Date().toISOString() }).eq("id", req.id);
    if (error) { setError(getErrorMessage(error)); return; }
    setLectureRequests(prev => ({
      ...prev,
      [req.lecture_id]: (prev[req.lecture_id] ?? []).map(r => r.id === req.id ? { ...r, status: "rejected", rejected_reason: reason } : r),
    }));
    setLecReqRejectOpen(p => ({ ...p, [req.id]: false }));
    setLecReqRejectReason(p => ({ ...p, [req.id]: "" }));
    setMessage("강의 열람을 거절했어요");
    try {
      await supabase.from("notifications").insert({
        user_id: req.user_id, type: "lecture_access_rejected", sender_name: "타미", is_read: false,
      });
      fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: req.user_id, title: "강의 신청이 거절됐어요", body: reason.trim().slice(0, 80), url: "/lectures" }),
      }).catch(() => {});
    } catch { /* ignore */ }
  };

  const handleToggleLectureApproval = async (id: string, current: boolean) => {
    await supabase.from("lectures").update({ requires_approval: !current }).eq("id", id);
    setLectures(prev => prev.map(l => l.id === id ? { ...l, requires_approval: !current } : l));
    if (!current) await loadLectureRequests([...Object.keys(lectureRequests), id]);
  };

  const loadMaterials = async (challengeId: string) => {
    const { data } = await supabase
      .from("materials")
      .select("id, title, description, file_url, created_at")
      .eq("challenge_id", challengeId)
      .order("created_at", { ascending: false });
    setMaterials((data as Material[]) ?? []);
  };

  useEffect(() => {
    if (!activeChallengeId) return;
    if (tab === "submissions") loadSubmissions(activeChallengeId);
    else if (tab === "missions") loadMissions(activeChallengeId);
    else if (tab === "announcements") loadAnnouncements(activeChallengeId);
    else if (tab === "feedback_requests") loadFeedbackRequests();
    else if (tab === "lectures") { loadLectures(activeChallengeId); loadMaterials(activeChallengeId); }
  }, [activeChallengeId, tab]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Tab 1 actions ── */

  const handleApproveApplicant = async (applicant: Applicant) => {
    try {
      const { error: e1 } = await supabase.from("profiles")
        .update({ approval_status: "approved", approved_at: new Date().toISOString() }).eq("id", applicant.id);
      if (e1) throw e1;

      const challengeId = applicant.applied_challenge_id ?? activeChallengeId;
      if (challengeId) {
        await supabase.from("challenge_members").upsert({
          challenge_id: challengeId, user_id: applicant.id,
        }, { onConflict: "user_id,challenge_id", ignoreDuplicates: true });
        setChallengeMemberCounts(prev => ({ ...prev, [challengeId]: (prev[challengeId] ?? 0) + 1 }));
      }

      setApplicants(prev => prev.map(a => a.id === applicant.id ? { ...a, approval_status: "approved" } : a));
      setMessage("승인 완료");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  const handleFullReset = async (applicant: Applicant) => {
    try {
      await Promise.all([
        supabase.from("profiles").update({ total_points: 0, current_streak: 0, credit_count: 0 }).eq("id", applicant.id),
        supabase.from("submissions").delete().eq("user_id", applicant.id),
        supabase.from("comments").delete().eq("user_id", applicant.id),
        supabase.from("notifications").delete().eq("user_id", applicant.id),
        supabase.from("boosts").update({ is_active: false }).eq("user_id", applicant.id),
        supabase.from("credit_logs").insert({ user_id: applicant.id, delta: 0, reason: "admin_reset", meta: null }),
      ]);
      setResetConfirmApp(p => ({ ...p, [applicant.id]: false }));
      setMessage(`@${applicant.instagram_handle} 완전 초기화 완료`);
    } catch (e) { setError(getErrorMessage(e)); }
  };

  const handleMoveChallenge = async (applicant: Applicant, targetChallengeId: string, reset: boolean) => {
    if (!targetChallengeId) return;
    try {
      const profileUpdate: Record<string, unknown> = { applied_challenge_id: targetChallengeId };
      if (reset) { profileUpdate.total_points = 0; profileUpdate.current_streak = 0; }
      await Promise.all([
        supabase.from("challenge_members").upsert({
          challenge_id: targetChallengeId,
          user_id: applicant.id,
        }, { onConflict: "user_id,challenge_id", ignoreDuplicates: true }),
        supabase.from("profiles").update(profileUpdate).eq("id", applicant.id),
        ...(applicant.applied_challenge_id && applicant.applied_challenge_id !== targetChallengeId
          ? [supabase.from("challenge_members").delete().eq("user_id", applicant.id).eq("challenge_id", applicant.applied_challenge_id)]
          : []),
      ]);
      setChallengeMemberCounts(prev => ({ ...prev, [targetChallengeId]: (prev[targetChallengeId] ?? 0) + 1 }));
      setApplicants(prev => prev.map(a => a.id === applicant.id ? { ...a, applied_challenge_id: targetChallengeId } : a));
      setMoveOpenApp(p => ({ ...p, [applicant.id]: false }));
      setMessage(`@${applicant.instagram_handle} → ${challenges.find(c => c.id === targetChallengeId)?.title ?? ""} 이동 완료`);
    } catch (e) { setError(getErrorMessage(e)); }
  };

  const handleRejectApplicant = async (id: string) => {
    try {
      const { error: e } = await supabase.from("profiles")
        .update({ approval_status: "rejected" }).eq("id", id);
      if (e) throw e;
      setApplicants(prev => prev.map(a => a.id === id ? { ...a, approval_status: "rejected" } : a));
      setRejectOpenApp(p => ({ ...p, [id]: false }));
      setRejectReasonApp(p => ({ ...p, [id]: "" }));
      setMessage("거절 완료");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  /* ── Tab 2 actions ── */

  const handleAddChallenge = async (e: FormEvent) => {
    e.preventDefault();
    if (!newChTitle.trim() || !newChStart || !newChEnd) {
      setError("제목, 시작일, 종료일은 필수입니다."); return;
    }
    try {
      if (newChActive) {
        await supabase.from("challenges").update({ is_active: false }).eq("is_active", true);
        setChallenges(prev => prev.map(c => ({ ...c, is_active: false })));
      }
      const { data, error: e2 } = await supabase.from("challenges").insert({
        title: newChTitle,
        cohort: newChCohort ? parseInt(newChCohort, 10) : null,
        description: newChDesc || null,
        start_date: new Date(newChStart).toISOString(),
        end_date: new Date(newChEnd).toISOString(),
        is_active: newChActive,
      }).select().single();
      if (e2) throw e2;
      const newCh = data as Challenge;
      setChallenges(prev => [newCh, ...prev]);
      if (newChActive) setActiveChallengeId(newCh.id);
      setNewChTitle(""); setNewChCohort(""); setNewChDesc(""); setNewChStart(""); setNewChEnd(""); setNewChActive(true);
      setMessage("챌린지 등록 완료");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  const handleToggleChallenge = async (id: string, currentActive: boolean) => {
    try {
      if (!currentActive) {
        await supabase.from("challenges").update({ is_active: false }).eq("is_active", true);
        setChallenges(prev => prev.map(c => ({ ...c, is_active: false })));
      }
      const { error: e } = await supabase.from("challenges").update({ is_active: !currentActive }).eq("id", id);
      if (e) throw e;
      setChallenges(prev => prev.map(c => c.id === id ? { ...c, is_active: !currentActive } : c));
      setMessage(currentActive ? "챌린지 종료" : "챌린지 활성화");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  const handleToggleResult = async (id: string, currentShowResult: boolean) => {
    try {
      const { error: e } = await supabase.from("challenges").update({ show_result: !currentShowResult }).eq("id", id);
      if (e) throw e;
      setChallenges(prev => prev.map(c => c.id === id ? { ...c, show_result: !currentShowResult } : c));
      setMessage(currentShowResult ? "결과 비공개로 변경" : "결과 공개됨");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  /* ── Tab 3 actions ── */

  const calcPoints = (sub: Submission): number => {
    if (sub.mission_id) return sub.missions?.points ?? 0;
    const priorApproved = submissions.filter(
      s => s.user_id === sub.user_id && s.mission_id === null &&
           s.status === "approved" && s.week_number === sub.week_number && s.id !== sub.id
    ).length;
    return priorApproved < 2 ? 60 : 20;
  };

  const handleApproveSubmission = async (sub: Submission) => {
    if (processingSubId) return;
    setProcessingSubId(sub.id);
    const pts = calcPoints(sub);
    try {
      const { error: e1 } = await supabase.from("submissions")
        .update({ status: "approved", points_earned: pts, rejected_reason: null }).eq("id", sub.id);
      if (e1) throw e1;
      await addPoints(supabase, sub.user_id, pts);
      setSubmissions(prev => prev.map(s => s.id === sub.id ? { ...s, status: "approved", points_earned: pts } : s));
      setMessage(`승인 완료 (+${pts}P)`);

      try {
        await supabase.from("notifications").insert({
          user_id: sub.user_id,
          type: "submission_approved",
          submission_id: sub.id,
          sender_name: "타미",
          is_read: false,
        });
        fetch("/api/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_id: sub.user_id,
            title: "제출한 콘텐츠가 승인되었어요! 🎉",
            body: `포인트 ${pts}P가 적립되었습니다`,
            url: `/submissions/${sub.id}`,
          }),
        }).catch(() => {});
      } catch { /* ignore */ }
    } catch (e) { setError(getErrorMessage(e)); }
    finally { setProcessingSubId(null); }
  };

  const handleRejectSubmission = async (id: string) => {
    const reason = rejectReason[id] ?? "";
    if (!reason.trim()) { setError("반려 사유를 입력해주세요."); return; }
    if (processingSubId) return;
    setProcessingSubId(id);
    try {
      const target = submissions.find(s => s.id === id);
      const { error: e } = await supabase.from("submissions")
        .update({ status: "rejected", rejected_reason: reason }).eq("id", id);
      if (e) throw e;
      setSubmissions(prev => prev.map(s => s.id === id ? { ...s, status: "rejected", rejected_reason: reason } : s));
      setRejectOpen(p => ({ ...p, [id]: false }));
      setRejectReason(p => ({ ...p, [id]: "" }));

      // 메인 릴스는 제출 즉시 자동 승인되어 포인트가 지급되므로, 반려 시 지급됐던 포인트를 회수한다
      if (target && target.status === "approved" && (target.points_earned ?? 0) > 0) {
        await addPoints(supabase, target.user_id, -target.points_earned);
      }
      setMessage("반려 처리 완료");

      if (target) {
        try {
          await supabase.from("notifications").insert({
            user_id: target.user_id,
            type: "submission_rejected",
            submission_id: id,
            sender_name: "타미",
            is_read: false,
          });
          fetch("/api/push/send", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              user_id: target.user_id,
              title: "제출한 콘텐츠가 반려됐어요",
              body: reason.trim().slice(0, 80),
              url: `/submissions/${id}`,
            }),
          }).catch(() => {});
        } catch { /* ignore */ }
      }
    } catch (e) { setError(getErrorMessage(e)); }
    finally { setProcessingSubId(null); }
  };

  /* ── Tab 4 actions ── */

  const handleAddMission = async (e: FormEvent) => {
    e.preventDefault();
    const pts = parseInt(newMPoints, 10);
    if (!newMTitle.trim() || isNaN(pts)) { setError("제목과 포인트를 입력해주세요."); return; }
    try {
      const { data, error: e2 } = await supabase.from("missions").insert({
        title: newMTitle, description: newMDesc, points: pts,
        mission_type: newMType,
        week_number: newMWeek ? parseInt(newMWeek, 10) : 1,
        is_active: true,
        deadline: newMDeadline ? new Date(newMDeadline).toISOString() : null,
        challenge_id: activeChallengeId || null,
      }).select().single();
      if (e2) throw e2;
      setMissions(prev => [...prev, data as Mission]);
      setNewMTitle(""); setNewMDesc(""); setNewMPoints(""); setNewMWeek(""); setNewMDeadline("");
      setMessage("미션 등록 완료");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  const handleToggleMission = async (id: string, isActive: boolean) => {
    try {
      const { error: e } = await supabase.from("missions").update({ is_active: !isActive }).eq("id", id);
      if (e) throw e;
      setMissions(prev => prev.map(m => m.id === id ? { ...m, is_active: !isActive } : m));
    } catch (e) { setError(getErrorMessage(e)); }
  };

  const handleDeleteMission = async (id: string) => {
    try {
      const { error: e } = await supabase.from("missions").delete().eq("id", id);
      if (e) throw e;
      setMissions(prev => prev.filter(m => m.id !== id));
      setMessage("미션 삭제 완료");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  /* ── Tab 5 actions ── */

  const handleAddAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!newAnnTitle.trim()) { setError("제목을 입력해주세요."); return; }
    try {
      const { data, error: err } = await supabase.from("announcements").insert({
        title: newAnnTitle,
        content: newAnnContent.trim(),
        link_url: newAnnLinkUrl || null,
        link_label: newAnnLinkLabel || "바로가기",
        is_pinned: newAnnPinned,
        challenge_id: newAnnChallengeId === "__all__" ? null : newAnnChallengeId,
      }).select().single();
      if (err) throw err;
      setAnnouncements(prev => [data as Announcement, ...prev]);
      setNewAnnTitle("");
      setNewAnnContent("");
      setNewAnnChallengeId("__all__");
      setNewAnnLinkUrl("");
      setNewAnnLinkLabel("바로가기");
      setNewAnnPinned(false);
      setMessage("공지사항 등록 완료");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    try {
      const { error: e } = await supabase.from("announcements").delete().eq("id", id);
      if (e) throw e;
      setAnnouncements(prev => prev.filter(a => a.id !== id));
      setMessage("공지사항 삭제 완료");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  /* ── Tab 6 actions ── */

  const handleFbReqAccept = async (req: FeedbackRequest) => {
    try {
      const { error: e } = await supabase
        .from("feedback_requests").update({ status: "accepted" }).eq("id", req.id);
      if (e) throw e;
      await supabase.from("notifications").insert({
        user_id: req.user_id,
        type: "feedback_request_accepted",
        submission_id: req.submission_id,
        sender_name: "타미",
        is_read: false,
      });
      setFeedbackRequests(prev => prev.map(r => r.id === req.id ? { ...r, status: "accepted" } : r));
      setMessage("피드백 요청을 수락했어요");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  const handleFbReqReject = async (req: FeedbackRequest) => {
    try {
      const { error: e } = await supabase
        .from("feedback_requests").update({ status: "rejected" }).eq("id", req.id);
      if (e) throw e;
      await addCredits(supabase, req.user_id, 1);
      await supabase.from("credit_logs").insert({ user_id: req.user_id, delta: 1, reason: "tami_rejected_refund", meta: { submission_id: req.submission_id } });
      await supabase.from("notifications").insert({
        user_id: req.user_id,
        type: "feedback_request_rejected",
        submission_id: req.submission_id,
        sender_name: "타미",
        is_read: false,
      });
      setFeedbackRequests(prev => prev.map(r => r.id === req.id ? { ...r, status: "rejected" } : r));
      setMessage("피드백 요청을 거절했어요 (크래딧 반환됨)");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  /* ── Tab 7 actions — 강의 관리 ── */

  const handleAddLecture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLecTitle.trim() || !activeChallengeId) return;
    try {
      const { data, error: e2 } = await supabase.from("lectures").insert({
        challenge_id: activeChallengeId,
        title: newLecTitle.trim(),
        week_number: newLecWeek ? parseInt(newLecWeek, 10) : null,
        youtube_url: newLecYoutube.trim() || null,
        description: newLecDesc.trim() || null,
        is_active: true,
        requires_approval: newLecRequiresApproval,
      }).select("id, week_number, title, description, youtube_url, is_active, requires_approval").single();
      if (e2) throw e2;
      setLectures(prev => [data as Lecture, ...prev]);
      setNewLecTitle(""); setNewLecWeek(""); setNewLecYoutube(""); setNewLecDesc(""); setNewLecRequiresApproval(false);
      setMessage("강의가 등록됐어요");
    } catch (e) { setError(getErrorMessage(e)); }
  };

  const handleToggleLecture = async (id: string, isActive: boolean) => {
    await supabase.from("lectures").update({ is_active: !isActive }).eq("id", id);
    setLectures(prev => prev.map(l => l.id === id ? { ...l, is_active: !isActive } : l));
  };

  const handleDeleteLecture = async (id: string) => {
    if (!confirm("강의를 삭제할까요?")) return;
    await supabase.from("lectures").delete().eq("id", id);
    setLectures(prev => prev.filter(l => l.id !== id));
    setMessage("강의 삭제 완료");
  };

  const handleUploadMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMatFile || !newMatTitle.trim() || !activeChallengeId) return;
    setMatUploading(true);
    try {
      // 1) 업로드용 signed URL 발급 (파일 용량과 무관하게 작은 요청)
      const prepRes = await fetch("/api/admin/upload-material", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: activeChallengeId, filename: newMatFile.name }),
      });
      const prepJson = await prepRes.json();
      if (!prepRes.ok) throw new Error(prepJson.error ?? "업로드 준비 실패");

      // 2) 브라우저에서 Storage로 직접 업로드 (Vercel 함수를 거치지 않아 용량 제한 없음)
      const { error: upErr } = await supabase.storage
        .from("materials")
        .uploadToSignedUrl(prepJson.path, prepJson.token, newMatFile);
      if (upErr) throw upErr;

      // 3) DB 레코드 생성
      const finalizeRes = await fetch("/api/admin/upload-material/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: activeChallengeId,
          title: newMatTitle.trim(),
          description: newMatDesc.trim(),
          fileUrl: prepJson.publicUrl,
        }),
      });
      const finalizeJson = await finalizeRes.json();
      if (!finalizeRes.ok) throw new Error(finalizeJson.error ?? "저장 실패");

      setMaterials(prev => [finalizeJson.material as Material, ...prev]);
      setNewMatTitle(""); setNewMatDesc(""); setNewMatFile(null);
      setMessage("자료 업로드 완료");
    } catch (e) { setError(getErrorMessage(e)); }
    finally { setMatUploading(false); }
  };

  const handleDeleteMaterial = async (id: string) => {
    await supabase.from("materials").delete().eq("id", id);
    setMaterials(prev => prev.filter(m => m.id !== id));
    setMessage("자료 삭제 완료");
  };

  /* ── Derived ── */

  const filteredApplicants = useMemo(() => {
    return applicants.filter(a => {
      if (applicantFilter !== "all" && a.approval_status !== applicantFilter) return false;
      if (applicantCohortFilter !== "all" && a.applied_challenge_id !== applicantCohortFilter) return false;
      return true;
    });
  }, [applicants, applicantFilter, applicantCohortFilter]);

  const filteredFeedbackRequests = useMemo(() => {
    if (fbReqFilter === "all") return feedbackRequests;
    return feedbackRequests.filter(r => r.status === fbReqFilter);
  }, [feedbackRequests, fbReqFilter]);

  const filteredSubmissions = useMemo(() => {
    return submissions.filter(s => {
      if (subStatusFilter === "pending" && s.status !== null) return false;
      if (subStatusFilter === "approved" && s.status !== "approved") return false;
      if (subStatusFilter === "rejected" && s.status !== "rejected") return false;
      if (subWeekFilter !== "all" && String(s.week_number) !== subWeekFilter) return false;
      return true;
    });
  }, [submissions, subStatusFilter, subWeekFilter]);

  /* ── Loading ── */

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--md-background)", padding: "24px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "1200px", margin: "0 auto" }}>
          {[56, 48, 400].map((h, i) => (
            <div key={i} className="card" style={{ height: `${h}px`, background: "var(--md-surface-2)" }} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={{ height: "100vh", overflowY: "auto", background: "var(--md-background)" }}>

      {/* Sticky header */}
      <div style={{
        position: "sticky", top: 0, zIndex: 100,
        background: "var(--md-surface)", borderBottom: "1px solid var(--md-outline-variant)",
        padding: "0 24px", display: "flex", alignItems: "center", justifyContent: "space-between",
        height: "56px",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <span className="sidebar-logo" style={{ borderBottom: "none", padding: 0 }}>REEL CHALLENGE</span>
          <span className="badge badge-primary">관리자</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          {challenges.length > 0 && (
            <select
              className="form-input"
              style={{ margin: 0, fontSize: "12px", padding: "5px 10px", width: "auto" }}
              value={activeChallengeId}
              onChange={e => setActiveChallengeId(e.target.value)}
            >
              {challenges.map(c => (
                <option key={c.id} value={c.id}>
                  {c.cohort ? `${c.cohort}기 ` : ""}{c.title}{c.is_active ? " ●" : ""}
                </option>
              ))}
            </select>
          )}
          <button onClick={async () => { await supabase.auth.signOut(); router.replace("/login"); }} style={{ fontSize: "12px", padding: "5px 12px", background: "var(--md-surface-2)", border: "1px solid var(--md-outline-variant)", borderRadius: "var(--md-shape-xs)", color: "var(--md-on-surface-variant)", cursor: "pointer", display: "flex", alignItems: "center", gap: "5px" }}>
            <i className="ti ti-logout" />로그아웃
          </button>
        </div>
      </div>

      <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "24px" }}>

        {/* Tab bar */}
        <div className="tab-bar" style={{ marginBottom: "20px" }}>
          {TAB_LABELS.map(({ key, label }) => (
            <div
              key={key}
              className={`tab-item${tab === key ? " active" : ""}`}
              onClick={() => { setTab(key); setMessage(null); setError(null); }}
            >
              {label}
            </div>
          ))}
        </div>

        {message && <p className="msg-ok" style={{ marginBottom: "12px" }}>{message}</p>}
        {error && <p className="msg-err" style={{ marginBottom: "12px" }}>{error}</p>}

        {/* ── Tab 1: 가입 신청 관리 ── */}
        {tab === "applicants" && (
          <div>
            {/* 필터 헤더 */}
            <div className="card" style={{ marginBottom: 16, padding: "16px 20px" }}>
              {/* 기수 필터 */}
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--md-outline)", letterSpacing: "0.05em", marginBottom: 6, textTransform: "uppercase" }}>기수</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {[{ id: "all", label: "전체", count: applicants.length },
                    ...challenges.map(c => ({
                      id: c.id,
                      label: c.cohort ? `${c.cohort}기` : c.title,
                      count: applicants.filter(a => a.applied_challenge_id === c.id).length,
                    }))
                  ].map(opt => {
                    const active = opt.id === applicantCohortFilter;
                    return (
                      <button key={opt.id} onClick={() => setApplicantCohortFilter(opt.id)} style={{
                        display: "flex", alignItems: "center", gap: 6,
                        padding: "6px 14px", borderRadius: 20, fontSize: 13, fontWeight: 600,
                        border: active ? "none" : "1.5px solid var(--md-outline-variant)",
                        background: active ? "var(--md-primary)" : "transparent",
                        color: active ? "#fff" : "var(--md-on-surface-variant)",
                        cursor: "pointer", transition: "all 0.15s",
                      }}>
                        {opt.label}
                        <span style={{
                          fontSize: 11, fontWeight: 700, padding: "1px 6px", borderRadius: 10,
                          background: active ? "rgba(255,255,255,0.25)" : "var(--md-surface-2)",
                          color: active ? "#fff" : "var(--md-on-surface-variant)",
                        }}>{opt.count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              {/* 상태 필터 */}
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--md-outline)", letterSpacing: "0.05em", marginBottom: 6, textTransform: "uppercase" }}>상태</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {([
                    { key: "all", label: "전체", dot: null },
                    { key: "pending", label: "대기중", dot: "#F59E0B" },
                    { key: "approved", label: "승인됨", dot: "#10B981" },
                    { key: "rejected", label: "거절됨", dot: "#EF4444" },
                  ] as { key: ApplicantFilter; label: string; dot: string | null }[]).map(f => {
                    const active = f.key === applicantFilter;
                    const count = applicants.filter(a => {
                      const cohortOk = applicantCohortFilter === "all" ? true : a.applied_challenge_id === applicantCohortFilter;
                      return cohortOk && (f.key === "all" ? true : a.approval_status === f.key);
                    }).length;
                    return (
                      <button key={f.key} onClick={() => setApplicantFilter(f.key)} style={{
                        display: "flex", alignItems: "center", gap: 6,
                        padding: "6px 14px", borderRadius: 20, fontSize: 13, fontWeight: 600,
                        border: active ? "none" : "1.5px solid var(--md-outline-variant)",
                        background: active ? "var(--md-on-surface)" : "transparent",
                        color: active ? "var(--md-background)" : "var(--md-on-surface-variant)",
                        cursor: "pointer", transition: "all 0.15s",
                      }}>
                        {f.dot && <span style={{ width: 7, height: 7, borderRadius: "50%", background: f.dot, display: "inline-block" }} />}
                        {f.label}
                        <span style={{
                          fontSize: 11, fontWeight: 700, padding: "1px 6px", borderRadius: 10,
                          background: active ? "rgba(255,255,255,0.15)" : "var(--md-surface-2)",
                          color: active ? "var(--md-background)" : "var(--md-on-surface-variant)",
                        }}>{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 유저 목록 */}
            <div className="card" style={{ padding: 0, overflow: "hidden" }}>
              <div style={{ overflowX: "auto" }}>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th style={{ paddingLeft: 20 }}>유저</th>
                    <th>기수</th>
                    <th>신청일</th>
                    <th>상태</th>
                    <th style={{ paddingRight: 20 }}>액션</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredApplicants.length === 0 ? (
                    <tr><td colSpan={5} style={{ color: "var(--md-outline)", paddingLeft: 20, paddingTop: 24, paddingBottom: 24 }}>해당 신청자 없음</td></tr>
                  ) : filteredApplicants.map(a => {
                    const appliedCh = challenges.find(c => c.id === a.applied_challenge_id);
                    return (
                      <React.Fragment key={a.id}>
                        <tr>
                          <td style={{ paddingLeft: 20 }}>
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 13 }}>@{a.instagram_handle}</div>
                              {a.username && <div style={{ fontSize: 11, color: "var(--md-outline)", marginTop: 1 }}>{a.username}</div>}
                            </div>
                          </td>
                          <td>
                            {appliedCh
                              ? <span style={{ fontSize: 12, fontWeight: 600, padding: "2px 8px", borderRadius: 8, background: "var(--md-primary-container)", color: "var(--md-primary)" }}>
                                  {appliedCh.cohort ? `${appliedCh.cohort}기` : appliedCh.title}
                                </span>
                              : <span style={{ color: "var(--md-outline)", fontSize: 12 }}>미배정</span>}
                          </td>
                          <td style={{ color: "var(--md-outline)", fontSize: 12 }}>
                            {a.created_at ? parseDbDate(a.created_at).toLocaleDateString("ko-KR", { month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" }) : "-"}
                          </td>
                          <td>
                            {a.approval_status === "pending"
                              ? <span className="badge badge-warning">대기</span>
                              : a.approval_status === "approved"
                              ? <span className="badge badge-success">승인</span>
                              : <span className="badge badge-error">거절</span>}
                          </td>
                          <td style={{ paddingRight: 20 }}>
                            <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
                              {/* 주요 액션 */}
                              {a.approval_status !== "approved" && (
                                <ActionBtn label="✓ 승인" onClick={() => handleApproveApplicant(a)} color="var(--md-success)" />
                              )}
                              {a.approval_status !== "rejected" && (
                                <ActionBtn label="✕ 거절" onClick={() => setRejectOpenApp(p => ({ ...p, [a.id]: true }))} color="var(--md-error)" />
                              )}
                              {/* 구분선 */}
                              <span style={{ width: 1, height: 16, background: "var(--md-outline-variant)", display: "inline-block", margin: "0 2px" }} />
                              {/* 보조 액션 */}
                              {a.login_id && (
                                <ActionBtn label="프로필" onClick={() => window.open(`/profile/${a.login_id}`, "_blank")} />
                              )}
                              <ActionBtn label="비번" onClick={() => setPwOpenApp(p => ({ ...p, [a.id]: !p[a.id] }))} />
                              {a.approval_status === "approved" && (
                                <ActionBtn label="기수이동" onClick={() => {
                                  setMoveOpenApp(p => ({ ...p, [a.id]: !p[a.id] }));
                                  setMoveTargetApp(p => ({ ...p, [a.id]: challenges[0]?.id ?? "" }));
                                }} />
                              )}
                              {a.approval_status === "approved" && (
                                <ActionBtn label="초기화" onClick={() => setResetConfirmApp(p => ({ ...p, [a.id]: !p[a.id] }))} color="#FF6B00" />
                              )}
                            </div>
                          </td>
                        </tr>
                        {rejectOpenApp[a.id] && (
                          <tr>
                            <td colSpan={5} style={{ padding: "10px 20px", background: "#FFF5F5", borderLeft: "3px solid var(--md-error)" }}>
                              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--md-error)", whiteSpace: "nowrap" }}>거절 사유</span>
                                <input
                                  className="form-input"
                                  style={{ margin: 0, flex: 1, fontSize: 12, padding: "6px 10px" }}
                                  placeholder="사유 입력 (선택)"
                                  value={rejectReasonApp[a.id] ?? ""}
                                  onChange={ev => setRejectReasonApp(p => ({ ...p, [a.id]: ev.target.value }))}
                                />
                                <ActionBtn label="거절 확정" onClick={() => handleRejectApplicant(a.id)} color="var(--md-error)" />
                                <ActionBtn label="취소" onClick={() => setRejectOpenApp(p => ({ ...p, [a.id]: false }))} />
                              </div>
                            </td>
                          </tr>
                        )}
                        {moveOpenApp[a.id] && (
                          <tr>
                            <td colSpan={5} style={{ padding: "10px 20px", background: "#F0EEFF", borderLeft: "3px solid var(--md-primary)" }}>
                              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--md-primary)", whiteSpace: "nowrap" }}>기수 이동</span>
                                <select
                                  className="form-input"
                                  style={{ margin: 0, flex: 1, minWidth: 140, fontSize: 12, padding: "6px 10px" }}
                                  value={moveTargetApp[a.id] ?? ""}
                                  onChange={ev => setMoveTargetApp(p => ({ ...p, [a.id]: ev.target.value }))}
                                >
                                  {challenges.map(c => (
                                    <option key={c.id} value={c.id}>
                                      {c.cohort ? `${c.cohort}기 ` : ""}{c.title}
                                    </option>
                                  ))}
                                </select>
                                <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, whiteSpace: "nowrap", cursor: "pointer" }}>
                                  <input
                                    type="checkbox"
                                    checked={moveResetApp[a.id] ?? false}
                                    onChange={ev => setMoveResetApp(p => ({ ...p, [a.id]: ev.target.checked }))}
                                  />
                                  포인트·스트릭 초기화
                                </label>
                                <ActionBtn label="이동" onClick={() => handleMoveChallenge(a, moveTargetApp[a.id] ?? "", moveResetApp[a.id] ?? false)} color="var(--md-primary)" />
                                <ActionBtn label="취소" onClick={() => setMoveOpenApp(p => ({ ...p, [a.id]: false }))} />
                              </div>
                            </td>
                          </tr>
                        )}
                        {resetConfirmApp[a.id] && (
                          <tr>
                            <td colSpan={5} style={{ padding: "10px 20px", background: "#FFF0E6", borderLeft: "3px solid #FF6B00" }}>
                              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                <span style={{ fontSize: 12, fontWeight: 700, color: "#FF6B00" }}>
                                  ⚠️ @{a.instagram_handle}의 포인트·스트릭·티켓·서브미션·댓글·알림이 전부 삭제됩니다. 정말요?
                                </span>
                                <ActionBtn label="완전 초기화" onClick={() => handleFullReset(a)} color="var(--md-error)" />
                                <ActionBtn label="취소" onClick={() => setResetConfirmApp(p => ({ ...p, [a.id]: false }))} />
                              </div>
                            </td>
                          </tr>
                        )}
                        {pwOpenApp[a.id] && (
                          <tr>
                            <td colSpan={5} style={{ padding: "10px 20px", background: "var(--md-surface-2)", borderLeft: "3px solid var(--md-outline-variant)" }}>
                              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--md-on-surface)", whiteSpace: "nowrap" }}>
                                  새 비밀번호
                                </span>
                                <input
                                  className="form-input"
                                  style={{ margin: 0, flex: 1, fontSize: 12, padding: "6px 10px" }}
                                  type="text"
                                  placeholder="6자 이상"
                                  value={pwValueApp[a.id] ?? ""}
                                  onChange={ev => setPwValueApp(p => ({ ...p, [a.id]: ev.target.value }))}
                                />
                                <ActionBtn
                                  label="변경"
                                  color="var(--md-primary)"
                                  onClick={async () => {
                                    const pw = pwValueApp[a.id] ?? "";
                                    if (pw.length < 6) { setError("비밀번호는 6자 이상이어야 합니다."); return; }
                                    const res = await fetch("/api/admin/reset-password", {
                                      method: "POST",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({ userId: a.id, password: pw }),
                                  });
                                  const json = await res.json();
                                  if (!res.ok) { setError(json.error); return; }
                                  setMessage(`@${a.instagram_handle} 비밀번호 변경 완료`);
                                  setPwOpenApp(p => ({ ...p, [a.id]: false }));
                                  setPwValueApp(p => ({ ...p, [a.id]: "" }));
                                }}
                              />
                              <ActionBtn label="취소" onClick={() => setPwOpenApp(p => ({ ...p, [a.id]: false }))} />
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                </tbody>
              </table>
              </div>
            </div>
          </div>
        )}

        {/* ── Tab 2: 챌린지 관리 ── */}
        {tab === "challenges" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            <div className="card">
              <div className="card-title"><div className="card-title-bar" /><i className="ti ti-plus" />새 챌린지 등록</div>
              <form onSubmit={handleAddChallenge} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div className="grid-2" style={{ marginBottom: 0 }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">챌린지 제목 *</label>
                    <input className="form-input" placeholder="제목" value={newChTitle} onChange={e => setNewChTitle(e.target.value)} required />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">기수 (코호트)</label>
                    <input className="form-input" type="number" min="1" placeholder="예: 3" value={newChCohort} onChange={e => setNewChCohort(e.target.value)} />
                  </div>
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">설명</label>
                  <textarea
                    className="form-input"
                    placeholder="챌린지 설명..."
                    value={newChDesc}
                    onChange={e => setNewChDesc(e.target.value)}
                    rows={3}
                    style={{ resize: "vertical" }}
                  />
                </div>
                <div className="grid-2" style={{ marginBottom: 0 }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">시작일 *</label>
                    <input className="form-input" type="datetime-local" value={newChStart} onChange={e => setNewChStart(e.target.value)} style={{ colorScheme: "light" }} required />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">종료일 *</label>
                    <input className="form-input" type="datetime-local" value={newChEnd} onChange={e => setNewChEnd(e.target.value)} style={{ colorScheme: "light" }} required />
                  </div>
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", cursor: "pointer" }}>
                  <input type="checkbox" checked={newChActive} onChange={e => setNewChActive(e.target.checked)} />
                  <span style={{ color: "var(--md-on-surface-variant)" }}>활성 상태로 시작 (기존 활성 챌린지 자동 종료)</span>
                </label>
                <button type="submit" className="btn-primary">챌린지 등록</button>
              </form>
            </div>

            <div className="card">
              <div className="card-title"><div className="card-title-bar" /><i className="ti ti-list" />챌린지 목록</div>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>기수</th>
                    <th>제목</th>
                    <th>기간</th>
                    <th>인원</th>
                    <th>상태</th>
                    <th>액션</th>
                  </tr>
                </thead>
                <tbody>
                  {challenges.length === 0 ? (
                    <tr><td colSpan={6} style={{ color: "var(--md-outline)" }}>등록된 챌린지 없음</td></tr>
                  ) : challenges.map(c => (
                    <tr key={c.id}>
                      <td>{c.cohort ? `${c.cohort}기` : "-"}</td>
                      <td style={{ fontWeight: 500 }}>{c.title}</td>
                      <td style={{ color: "var(--md-outline)", fontSize: "11px" }}>
                        {new Date(c.start_date).toLocaleDateString("ko-KR")} ~<br />
                        {new Date(c.end_date).toLocaleDateString("ko-KR")}
                      </td>
                      <td>{challengeMemberCounts[c.id] ?? 0}명</td>
                      <td>
                        {c.is_active
                          ? <span className="badge badge-success">진행중</span>
                          : <span className="badge" style={{ background: "var(--md-surface-2)", color: "var(--md-outline)" }}>종료</span>}
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                          <ActionBtn
                            label={c.is_active ? "종료" : "활성화"}
                            onClick={() => handleToggleChallenge(c.id, c.is_active)}
                            color={c.is_active ? "var(--md-error)" : "var(--md-success)"}
                          />
                          <ActionBtn
                            label={c.show_result ? "결과 비공개" : "결과 공개"}
                            onClick={() => handleToggleResult(c.id, c.show_result)}
                            color={c.show_result ? "var(--md-outline)" : "var(--md-primary)"}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Tab 3: 제출 관리 ── */}
        {tab === "submissions" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
              <select
                className="form-input"
                style={{ margin: 0, fontSize: "12px", padding: "6px 10px", width: "auto" }}
                value={subStatusFilter}
                onChange={e => setSubStatusFilter(e.target.value as SubStatusFilter)}
              >
                <option value="all">전체 상태</option>
                <option value="pending">대기</option>
                <option value="approved">승인</option>
                <option value="rejected">반려</option>
              </select>
              <select
                className="form-input"
                style={{ margin: 0, fontSize: "12px", padding: "6px 10px", width: "auto" }}
                value={subWeekFilter}
                onChange={e => setSubWeekFilter(e.target.value)}
              >
                <option value="all">전체 주차</option>
                {[1, 2, 3, 4].map(w => <option key={w} value={String(w)}>{w}주차</option>)}
              </select>
              <span style={{ fontSize: "12px", color: "var(--md-outline)" }}>{filteredSubmissions.length}건</span>
            </div>

            <div className="card">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>인스타ID</th>
                    <th>미션</th>
                    <th>주차</th>
                    <th>URL</th>
                    <th>제출일</th>
                    <th>상태</th>
                    <th>액션</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSubmissions.length === 0 ? (
                    <tr><td colSpan={7} style={{ color: "var(--md-outline)" }}>제출 없음</td></tr>
                  ) : filteredSubmissions.map(s => (
                    <React.Fragment key={s.id}>
                      <tr
                        style={{ cursor: "pointer", transition: "background 0.15s ease" }}
                        onClick={() => router.push(`/submissions/${s.id}`)}
                      >
                        <td>{s.profiles?.instagram_handle ?? "-"}</td>
                        <td>
                          {s.mission_id
                            ? (s.missions?.title ?? "-")
                            : <span style={{ color: "var(--md-primary)", fontSize: "11px" }}>메인 콘텐츠</span>}
                        </td>
                        <td>{s.week_number}주차</td>
                        <td onClick={e => e.stopPropagation()}>
                          {s.reel_url.includes(".supabase.co/storage/") ? (
                            <img
                              src={s.reel_url}
                              alt="인증 이미지"
                              onClick={() => setPreviewUrl(s.reel_url)}
                              style={{ width: 40, height: 40, objectFit: "cover", borderRadius: "6px", cursor: "pointer", display: "block" }}
                            />
                          ) : (
                            <a
                              href={s.reel_url}
                              target="_blank"
                              rel="noreferrer"
                              style={{ color: "var(--md-primary)", fontSize: "11px", textDecoration: "none", display: "flex", alignItems: "center", gap: "4px" }}
                            >
                              <i className="ti ti-external-link" style={{ fontSize: "13px" }} />
                              보기
                            </a>
                          )}
                        </td>
                        <td style={{ color: "var(--md-outline)", fontSize: "11px" }}>
                          {parseDbDate(s.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
                        </td>
                        <td>
                          {s.status === "approved"
                            ? <span className="badge badge-success">승인</span>
                            : s.status === "rejected"
                            ? <span className="badge badge-error">반려</span>
                            : <span className="badge badge-warning">대기</span>}
                        </td>
                        <td onClick={e => e.stopPropagation()}>
                          <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                            {s.status !== "approved" && (
                              <ActionBtn
                                label={processingSubId === s.id ? "처리 중..." : `승인(+${calcPoints(s)}P)`}
                                onClick={() => handleApproveSubmission(s)}
                                color="var(--md-success)"
                                disabled={!!processingSubId}
                              />
                            )}
                            {s.status !== "rejected" && (
                              <ActionBtn
                                label="반려"
                                onClick={() => setRejectOpen(p => ({ ...p, [s.id]: true }))}
                                color="var(--md-error)"
                                disabled={!!processingSubId}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                      {rejectOpen[s.id] && (
                        <tr>
                          <td colSpan={7} style={{ padding: "8px 12px", background: "var(--md-error-container)" }}>
                            <div style={{ display: "flex", gap: "8px" }}>
                              <input
                                className="form-input"
                                style={{ margin: 0, flex: 1, fontSize: "12px", padding: "6px 10px" }}
                                placeholder="반려 사유..."
                                value={rejectReason[s.id] ?? ""}
                                onChange={ev => setRejectReason(p => ({ ...p, [s.id]: ev.target.value }))}
                              />
                              <ActionBtn label="확인" onClick={() => handleRejectSubmission(s.id)} color="var(--md-error)" />
                              <ActionBtn label="취소" onClick={() => setRejectOpen(p => ({ ...p, [s.id]: false }))} />
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Tab 4: 미션 관리 ── */}
        {tab === "missions" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            <div className="card">
              <div className="card-title"><div className="card-title-bar" /><i className="ti ti-plus" />새 미션 등록</div>
              <form onSubmit={handleAddMission} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div className="grid-2" style={{ marginBottom: 0 }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">제목 *</label>
                    <input className="form-input" placeholder="미션 제목" value={newMTitle} onChange={e => setNewMTitle(e.target.value)} required />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">설명</label>
                    <input className="form-input" placeholder="미션 설명" value={newMDesc} onChange={e => setNewMDesc(e.target.value)} />
                  </div>
                </div>
                <div className="grid-3" style={{ marginBottom: 0 }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">포인트 *</label>
                    <input className="form-input" type="number" min="1" placeholder="50" value={newMPoints} onChange={e => setNewMPoints(e.target.value)} required />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">주차</label>
                    <input className="form-input" type="number" min="1" placeholder="1" value={newMWeek} onChange={e => setNewMWeek(e.target.value)} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">마감일</label>
                    <input className="form-input" type="datetime-local" value={newMDeadline} onChange={e => setNewMDeadline(e.target.value)} style={{ colorScheme: "light" }} />
                  </div>
                </div>
                <div>
                  <div className="form-label" style={{ marginBottom: "6px" }}>타입</div>
                  <div className="tab-bar" style={{ margin: 0 }}>
                    {(["weekly", "sub"] as const).map(t => (
                      <div key={t} className={`tab-item${newMType === t ? " active" : ""}`} onClick={() => setNewMType(t)}>
                        {t === "weekly" ? "메인" : "서브"}
                      </div>
                    ))}
                  </div>
                </div>
                <button type="submit" className="btn-primary">미션 등록</button>
              </form>
            </div>

            <div className="card">
              <div className="card-title"><div className="card-title-bar" /><i className="ti ti-list" />미션 목록</div>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>미션명</th>
                    <th>타입</th>
                    <th>포인트</th>
                    <th>주차</th>
                    <th>마감일</th>
                    <th>상태</th>
                    <th>액션</th>
                  </tr>
                </thead>
                <tbody>
                  {missions.length === 0 ? (
                    <tr><td colSpan={7} style={{ color: "var(--md-outline)" }}>등록된 미션 없음</td></tr>
                  ) : missions.map(m => {
                    const expired = !!m.deadline && new Date(m.deadline) < new Date();
                    return (
                      <tr key={m.id} style={{ opacity: expired && m.is_active ? 0.6 : 1 }}>
                        <td>{m.title}</td>
                        <td>
                          <span className="badge badge-primary">
                            {m.mission_type === "weekly" ? "메인" : "서브"}
                          </span>
                        </td>
                        <td>{m.points}P</td>
                        <td>{m.week_number}주차</td>
                        <td style={{ color: "var(--md-outline)", fontSize: "11px" }}>
                          {m.deadline ? new Date(m.deadline).toLocaleDateString("ko-KR") : "-"}
                        </td>
                        <td>
                          {m.is_active
                            ? <span className="badge badge-success">활성</span>
                            : <span className="badge" style={{ background: "var(--md-surface-2)", color: "var(--md-outline)" }}>비활성</span>}
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: "4px" }}>
                            <ActionBtn
                              label={m.is_active ? "비활성화" : "활성화"}
                              onClick={() => handleToggleMission(m.id, m.is_active)}
                              color={m.is_active ? "var(--md-warning)" : "var(--md-success)"}
                            />
                            <ActionBtn label="삭제" onClick={() => handleDeleteMission(m.id)} color="var(--md-error)" />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Tab 5: 공지사항 관리 ── */}
        {tab === "announcements" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            <div className="card">
              <div className="card-title"><div className="card-title-bar" /><i className="ti ti-plus" />새 공지사항 등록</div>
              <form onSubmit={handleAddAnnouncement} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">제목 *</label>
                  <input
                    className="form-input"
                    placeholder="공지 제목"
                    value={newAnnTitle}
                    onChange={e => setNewAnnTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">본문 (선택)</label>
                  <textarea
                    className="form-input"
                    rows={3}
                    style={{ resize: "vertical" }}
                    placeholder="공지 내용을 입력하세요"
                    value={newAnnContent}
                    onChange={e => setNewAnnContent(e.target.value)}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">공개 대상</label>
                  <select
                    className="form-input"
                    value={newAnnChallengeId}
                    onChange={e => setNewAnnChallengeId(e.target.value)}
                  >
                    <option value="__all__">전체 (모든 챌린지)</option>
                    {challenges.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.cohort ? `${c.cohort}기 ` : ""}{c.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid-2" style={{ marginBottom: 0 }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">링크 URL</label>
                    <input
                      className="form-input"
                      placeholder="https://notion.so/..."
                      value={newAnnLinkUrl}
                      onChange={e => setNewAnnLinkUrl(e.target.value)}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">링크 버튼 텍스트</label>
                    <input
                      className="form-input"
                      placeholder="바로가기"
                      value={newAnnLinkLabel}
                      onChange={e => setNewAnnLinkLabel(e.target.value)}
                    />
                  </div>
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", cursor: "pointer" }}>
                  <input type="checkbox" checked={newAnnPinned} onChange={e => setNewAnnPinned(e.target.checked)} />
                  <span style={{ color: "var(--md-on-surface-variant)" }}>상단 고정</span>
                </label>
                <button type="submit" className="btn-primary">공지사항 등록</button>
              </form>
            </div>

            <div className="card">
              <div className="card-title"><div className="card-title-bar" /><i className="ti ti-list" />공지사항 목록</div>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>제목</th>
                    <th>링크</th>
                    <th>고정</th>
                    <th>등록일</th>
                    <th>액션</th>
                  </tr>
                </thead>
                <tbody>
                  {announcements.length === 0 ? (
                    <tr><td colSpan={5} style={{ color: "var(--md-outline)" }}>등록된 공지사항 없음</td></tr>
                  ) : announcements.map(a => (
                    <tr key={a.id}>
                      <td style={{ fontWeight: 500 }}>{a.title}</td>
                      <td>
                        {a.link_url ? (
                          <a href={a.link_url} target="_blank" rel="noreferrer" style={{ color: "var(--md-primary)", fontSize: "11px", textDecoration: "none" }}>
                            {a.link_label ?? "바로가기"} ↗
                          </a>
                        ) : "-"}
                      </td>
                      <td>{a.is_pinned ? <span className="badge badge-warning">고정</span> : "-"}</td>
                      <td style={{ color: "var(--md-outline)", fontSize: "11px" }}>
                        {parseDbDate(a.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
                      </td>
                      <td>
                        <ActionBtn label="삭제" onClick={() => handleDeleteAnnouncement(a.id)} color="var(--md-error)" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Tab 6: 피드백 요청 ── */}
        {tab === "feedback_requests" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {(["all", "pending", "accepted", "rejected"] as FbReqFilter[]).map(f => (
                <button
                  key={f}
                  className={f === fbReqFilter ? "btn-primary" : undefined}
                  style={{ fontSize: "12px", padding: "5px 14px", ...(f !== fbReqFilter ? { background: "var(--md-surface-2)", border: "1px solid var(--md-outline-variant)", borderRadius: "var(--md-shape-sm)", color: "var(--md-on-surface-variant)", cursor: "pointer" } : {}) }}
                  onClick={() => setFbReqFilter(f)}
                >
                  {f === "all" ? "전체" : f === "pending" ? "대기중" : f === "accepted" ? "수락됨" : "거절됨"}
                  {" "}
                  <span style={{ opacity: 0.65 }}>
                    ({feedbackRequests.filter(r => f === "all" ? true : r.status === f).length})
                  </span>
                </button>
              ))}
            </div>
            <div className="card">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>멤버</th>
                    <th>릴스</th>
                    <th>요청일</th>
                    <th>상태</th>
                    <th>액션</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFeedbackRequests.length === 0 ? (
                    <tr><td colSpan={5} style={{ color: "var(--md-outline)" }}>해당 요청 없음</td></tr>
                  ) : filteredFeedbackRequests.map(req => (
                    <tr key={req.id}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <EmojiAvatar emoji={req.profiles?.character_emoji ?? ""} userId={req.profiles?.instagram_handle ?? ""} size={22} />
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 600 }}>{req.profiles?.username ?? "-"}</div>
                            <div style={{ fontSize: 11, color: "var(--md-outline)" }}>{req.profiles?.instagram_handle ?? "-"}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div style={{ fontSize: 12 }}>
                          {req.submissions?.title
                            ? req.submissions.title
                            : req.submissions?.week_number
                            ? `${req.submissions.week_number}주차 콘텐츠`
                            : "릴스"}
                        </div>
                        {req.submissions?.id && (
                          <a
                            href={`/submissions/${req.submissions.id}`}
                            target="_blank"
                            rel="noreferrer"
                            style={{ fontSize: 11, color: "var(--md-primary)", textDecoration: "none" }}
                          >
                            보기 ↗
                          </a>
                        )}
                      </td>
                      <td style={{ color: "var(--md-outline)", fontSize: 11 }}>
                        {parseDbDate(req.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
                      </td>
                      <td>
                        {req.status === "pending"
                          ? <span className="badge badge-warning">대기중</span>
                          : req.status === "accepted"
                          ? <span className="badge badge-success">수락됨</span>
                          : <span className="badge badge-error">거절됨</span>}
                      </td>
                      <td>
                        {req.status === "pending" && (
                          <div style={{ display: "flex", gap: "4px" }}>
                            <ActionBtn label="수락" onClick={() => handleFbReqAccept(req)} color="var(--md-success)" />
                            <ActionBtn label="거절" onClick={() => handleFbReqReject(req)} color="var(--md-error)" />
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Tab 7: 강의 자료실 관리 ── */}
        {tab === "lectures" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>

            {/* ── 섹션 1: 강의 영상 ── */}
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--md-outline)", letterSpacing: 0.5, marginBottom: 10 }}>
                🎬 강의 영상
              </div>

              {/* 새 강의 등록 폼 */}
              <div className="card" style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>새 강의 등록</div>
                <form onSubmit={handleAddLecture} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 80px", gap: 10 }}>
                    <input className="form-input" style={{ margin: 0 }} placeholder="강의 제목 (필수)" value={newLecTitle} onChange={e => setNewLecTitle(e.target.value)} required />
                    <input className="form-input" style={{ margin: 0 }} placeholder="주차" type="number" min={1} value={newLecWeek} onChange={e => setNewLecWeek(e.target.value)} />
                  </div>
                  <input className="form-input" style={{ margin: 0 }} placeholder="YouTube URL (일부공개 링크)" value={newLecYoutube} onChange={e => setNewLecYoutube(e.target.value)} />
                  <textarea className="form-input" style={{ margin: 0, resize: "vertical", minHeight: 56 }} placeholder="설명 (선택, 강의 소개용 — 승인제 결제 안내는 자동으로 고정 노출됩니다)" value={newLecDesc} onChange={e => setNewLecDesc(e.target.value)} rows={2} />
                  <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                    <input type="checkbox" checked={newLecRequiresApproval} onChange={e => setNewLecRequiresApproval(e.target.checked)} />
                    승인제 (신청 → 관리자 승인 후 열람 가능)
                  </label>
                  <button type="submit" className="btn-primary" style={{ alignSelf: "flex-end", padding: "8px 20px" }} disabled={!newLecTitle.trim()}>등록</button>
                </form>
              </div>

              {/* 강의 목록 */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {lectures.length === 0 ? (
                  <div style={{ fontSize: 13, color: "var(--md-outline)", padding: "12px 4px" }}>등록된 강의가 없어요</div>
                ) : lectures.map(lec => {
                  const isExpanded = lectureExpandedId === lec.id;
                  return (
                    <div key={lec.id} className="card" style={{ padding: 0, overflow: "hidden", opacity: lec.is_active ? 1 : 0.55 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", cursor: "pointer" }} onClick={() => setLectureExpandedId(isExpanded ? null : lec.id)}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            {lec.week_number && <span style={{ fontSize: 10, fontWeight: 700, background: "var(--md-primary)", color: "#fff", borderRadius: 20, padding: "1px 7px" }}>{lec.week_number}주차</span>}
                            <span style={{ fontSize: 13, fontWeight: 700 }}>{lec.title}</span>
                            {!lec.is_active && <span style={{ fontSize: 10, fontWeight: 700, background: "#FFEBEE", color: "#E53935", borderRadius: 20, padding: "1px 7px" }}>비공개</span>}
                            {lec.requires_approval && <span style={{ fontSize: 10, fontWeight: 700, background: "#FFF3CD", color: "#8A6D08", borderRadius: 20, padding: "1px 7px" }}>승인제</span>}
                          </div>
                          {lec.youtube_url && <div style={{ fontSize: 11, color: "var(--md-outline)", marginTop: 2 }}>🎬 영상 있음</div>}
                        </div>
                        <div style={{ display: "flex", gap: 6, flexShrink: 0 }} onClick={e => e.stopPropagation()}>
                          <ActionBtn label={lec.requires_approval ? "승인제 해제" : "승인제로"} onClick={() => handleToggleLectureApproval(lec.id, lec.requires_approval)} color="var(--md-primary)" />
                          <ActionBtn label={lec.is_active ? "비공개" : "공개"} onClick={() => handleToggleLecture(lec.id, lec.is_active)} color={lec.is_active ? "var(--md-outline)" : "var(--md-success)"} />
                          <ActionBtn label="삭제" onClick={() => handleDeleteLecture(lec.id)} color="var(--md-error)" />
                        </div>
                        <i className={`ti ti-chevron-${isExpanded ? "up" : "down"}`} style={{ fontSize: 13, color: "var(--md-outline)" }} />
                      </div>
                      {isExpanded && (
                        <div style={{ borderTop: "1px solid var(--md-outline-variant)", padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
                          {lec.description && <div style={{ fontSize: 12, color: "var(--md-outline)", lineHeight: 1.6 }}>{lec.description}</div>}
                          {lec.youtube_url && <div style={{ fontSize: 11, background: "var(--md-surface-1)", borderRadius: 8, padding: "8px 12px", wordBreak: "break-all", color: "var(--md-primary)" }}>🎬 {lec.youtube_url}</div>}
                          {lec.requires_approval && (
                            <div style={{ marginTop: 8 }}>
                              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--md-outline)", marginBottom: 8 }}>신청 목록</div>
                              {(lectureRequests[lec.id] ?? []).length === 0 ? (
                                <div style={{ fontSize: 12, color: "var(--md-outline)" }}>아직 신청이 없어요</div>
                              ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                  {(lectureRequests[lec.id] ?? []).map(req => (
                                    <div key={req.id} style={{ background: "var(--md-surface-1)", borderRadius: 10, padding: "10px 12px" }}>
                                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                                        <div style={{ fontSize: 12 }}>
                                          <b>{req.profiles?.username ?? "-"}</b>
                                          <span style={{ color: "var(--md-outline)" }}> · @{req.instagram_handle ?? req.profiles?.instagram_handle ?? "-"}</span>
                                          <span style={{ color: "var(--md-outline)" }}> · 입금자명: {req.depositor_name}</span>
                                        </div>
                                        <span style={{
                                          fontSize: 10, fontWeight: 700, borderRadius: 20, padding: "1px 8px",
                                          background: req.status === "approved" ? "var(--md-success-container)" : req.status === "rejected" ? "#FFEBEE" : "#FFF3CD",
                                          color: req.status === "approved" ? "var(--md-success)" : req.status === "rejected" ? "#E53935" : "#8A6D08",
                                        }}>
                                          {req.status === "approved" ? "승인됨" : req.status === "rejected" ? "거절됨" : "대기중"}
                                        </span>
                                      </div>
                                      {req.status === "pending" && (
                                        <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                                          <ActionBtn label="승인" onClick={() => handleApproveLectureAccess(req)} color="var(--md-success)" />
                                          <ActionBtn label="거절" onClick={() => setLecReqRejectOpen(p => ({ ...p, [req.id]: !p[req.id] }))} color="var(--md-error)" />
                                        </div>
                                      )}
                                      {req.status === "rejected" && req.rejected_reason && (
                                        <div style={{ fontSize: 11, color: "var(--md-error)", marginTop: 6 }}>사유: {req.rejected_reason}</div>
                                      )}
                                      {lecReqRejectOpen[req.id] && (
                                        <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                                          <input
                                            className="form-input"
                                            style={{ margin: 0, flex: 1, fontSize: 12, padding: "6px 10px" }}
                                            placeholder="거절 사유"
                                            value={lecReqRejectReason[req.id] ?? ""}
                                            onChange={e => setLecReqRejectReason(p => ({ ...p, [req.id]: e.target.value }))}
                                          />
                                          <ActionBtn label="확인" onClick={() => handleRejectLectureAccess(req)} color="var(--md-error)" />
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ── 구분선 ── */}
            <div style={{ height: 1, background: "var(--md-outline-variant)" }} />

            {/* ── 섹션 2: PDF 자료 ── */}
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--md-outline)", letterSpacing: 0.5, marginBottom: 10 }}>
                📎 PDF 자료
              </div>

              {/* 자료 업로드 폼 */}
              <div className="card" style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>자료 업로드</div>
                <form onSubmit={handleUploadMaterial} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <input className="form-input" style={{ margin: 0 }} placeholder="자료 이름 (필수, 예: 2주차 워크시트)" value={newMatTitle} onChange={e => setNewMatTitle(e.target.value)} required />
                  <input className="form-input" style={{ margin: 0 }} placeholder="설명 (선택)" value={newMatDesc} onChange={e => setNewMatDesc(e.target.value)} />
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <label style={{
                      flex: 1, display: "flex", alignItems: "center", gap: 8, padding: "10px 14px",
                      border: "1.5px dashed var(--md-outline-variant)", borderRadius: 10, cursor: "pointer",
                      background: newMatFile ? "var(--md-primary-container)" : "var(--md-surface-1)",
                    }}>
                      <i className="ti ti-upload" style={{ fontSize: 16, color: "var(--md-primary)" }} />
                      <span style={{ fontSize: 12, color: newMatFile ? "var(--md-primary)" : "var(--md-outline)", fontWeight: 600 }}>
                        {newMatFile ? newMatFile.name : "파일 선택 (PDF, PPT, 이미지 등)"}
                      </span>
                      <input type="file" accept=".pdf,.pptx,.ppt,.doc,.docx,.xlsx,.xls,.png,.jpg,.jpeg" style={{ display: "none" }} onChange={e => setNewMatFile(e.target.files?.[0] ?? null)} />
                    </label>
                  </div>
                  <button type="submit" className="btn-primary" style={{ alignSelf: "flex-end", padding: "8px 20px" }} disabled={matUploading || !newMatTitle.trim() || !newMatFile}>
                    {matUploading ? "업로드 중..." : "업로드"}
                  </button>
                </form>
              </div>

              {/* 자료 목록 */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {materials.length === 0 ? (
                  <div style={{ fontSize: 13, color: "var(--md-outline)", padding: "12px 4px" }}>업로드된 자료가 없어요</div>
                ) : materials.map(mat => (
                  <div key={mat.id} className="card" style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px" }}>
                    <i className="ti ti-file-description" style={{ fontSize: 22, color: "var(--md-primary)", flexShrink: 0 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: "var(--md-on-surface)" }}>{mat.title}</div>
                      {mat.description && <div style={{ fontSize: 11, color: "var(--md-outline)", marginTop: 2 }}>{mat.description}</div>}
                    </div>
                    <a href={mat.file_url} target="_blank" rel="noopener noreferrer" style={{ flexShrink: 0 }}>
                      <ActionBtn label="열기" onClick={() => {}} color="var(--md-primary)" />
                    </a>
                    <ActionBtn label="삭제" onClick={() => handleDeleteMaterial(mat.id)} color="var(--md-error)" />
                  </div>
                ))}
              </div>
            </div>

          </div>
        )}

      </div>

      {/* Image preview modal */}
      {previewUrl && (
        <div
          onClick={() => setPreviewUrl(null)}
          style={{
            position: "fixed", inset: 0, zIndex: 50,
            background: "rgba(0,0,0,0.7)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
        >
          <button
            onClick={() => setPreviewUrl(null)}
            style={{
              position: "absolute", top: "16px", right: "16px",
              background: "rgba(255,255,255,0.15)", border: "none", borderRadius: "50%",
              width: "36px", height: "36px", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "#fff", fontSize: "18px",
            }}
          >
            <i className="ti ti-x" />
          </button>
          <img
            src={previewUrl}
            alt="인증 이미지"
            onClick={e => e.stopPropagation()}
            style={{ maxWidth: "80vw", maxHeight: "80vh", borderRadius: "10px", objectFit: "contain" }}
          />
        </div>
      )}
    </div>
  );
}
