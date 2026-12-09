"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import MobileTabBar from "@/components/MobileTabBar";
import CreditModal, { type MySub } from "@/components/CreditModal";
import { supabase } from "@/utils/supabase/client";
import EmojiAvatar from "@/components/EmojiAvatar";
import { getDefaultEmoji } from "@/lib/emoji";
import { timeAgo, getLevel, getWeekStart, parseDbDate } from "@/lib/utils";
import { addPoints as addPointsSafely, addCredits as addCreditsSafely } from "@/lib/points";
import LevelUpModal from "@/components/LevelUpModal";
import confetti from "canvas-confetti";

type CreditOpenData = { creditCount: number; userId: string; mySubs: MySub[] };

function InstagramEmbed({ url }: { url: string }) {
  const [imgFailed, setImgFailed] = useState(false);
  const isReel = /instagram\.com\/reels?\//.test(url);
  const isValidPost = /instagram\.com\/(p|reel|reels)\/[A-Za-z0-9_-]+/.test(url);
  // 실제 이미지가 로드되기 전까지의 기본 비율 추정치 — 릴스는 세로 영상, 게시물은 대체로 4:5
  const [aspectRatio, setAspectRatio] = useState(isReel ? 9 / 16 : 4 / 5);
  const thumbnailSrc = `/api/instagram-thumbnail?url=${encodeURIComponent(url)}`;

  return (
    <button
      onClick={() => window.open(url, "_blank")}
      style={{ position: "relative", overflow: "hidden", aspectRatio, width: "100%", background: "#f4f3ff", borderRadius: 12, border: "none", padding: 0, cursor: "pointer", display: "block" }}
      aria-label="인스타그램에서 보기"
    >
      {isValidPost && !imgFailed && (
        <img
          src={thumbnailSrc}
          alt=""
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" }}
          onLoad={e => {
            const img = e.currentTarget;
            if (img.naturalWidth && img.naturalHeight) setAspectRatio(img.naturalWidth / img.naturalHeight);
          }}
          onError={() => setImgFailed(true)}
        />
      )}
      {(!isValidPost || imgFailed) && (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, color: "#534AB7", fontWeight: 700, fontSize: 13 }}>
          <i className="ti ti-brand-instagram" style={{ fontSize: 16, color: "#E1306C" }} />
          인스타에서 보기
        </div>
      )}
    </button>
  );
}

type Submission = {
  id: string;
  user_id: string;
  mission_id: string | null;
  week_number: number | null;
  reel_url: string;
  comment: string | null;
  created_at: string;
  status: string | null;
  points_earned: number | null;
  profiles: {
    username: string;
    character_emoji: string | null;
    instagram_handle: string;
    role: string | null;
  } | null;
};

type Comment = {
  id: string;
  user_id: string;
  content: string;
  created_at: string;
  author_name: string | null;
  author_emoji: string | null;
  author_role: string | null;
  template_type: string | null;
  is_best: boolean;
  parent_comment_id: string | null;
};

type TemplateType = "good" | "improve" | "idea";
const TEMPLATE_LABELS: Record<TemplateType, { icon: string; label: string; prefix: string }> = {
  good:    { icon: "👍", label: "잘한 점",  prefix: "👍 잘한 점: " },
  improve: { icon: "🎯", label: "개선점",   prefix: "🎯 개선점: " },
  idea:    { icon: "💡", label: "아이디어", prefix: "💡 아이디어: " },
};

const TEMPLATE_STYLE: Record<string, { label: string; bg: string; color: string }> = {
  good:    { label: "잘한 점",  bg: "var(--md-success-container)", color: "var(--md-success)" },
  improve: { label: "개선점",   bg: "var(--md-warning-container)", color: "var(--md-secondary)" },
  idea:    { label: "아이디어", bg: "var(--md-primary-container)", color: "var(--md-primary)" },
};

function stripPrefix(content: string, type: string | null): string {
  if (!type || !TEMPLATE_LABELS[type as TemplateType]) return content;
  const prefix = TEMPLATE_LABELS[type as TemplateType].prefix;
  return content.startsWith(prefix) ? content.slice(prefix.length) : content;
}

function stripReplyMention(content: string): string {
  return content.replace(/^@\S+ /, "");
}

export default function SubmissionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [submission, setSubmission] = useState<Submission | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const [myRole, setMyRole] = useState<string | null>(null);
  const [myProfile, setMyProfile] = useState<{ username: string; character_emoji: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditModalData, setCreditModalData] = useState<CreditOpenData | null>(null);
  const [newComment, setNewComment] = useState("");
  const [template, setTemplate] = useState<TemplateType | null>(null);
  const [sending, setSending] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const [levelUpLevel, setLevelUpLevel] = useState<number | null>(null);
  const showToast = (msg: string, type: "ok" | "err" = "ok") => {
    setToast({ msg, err: type === "err" });
    setTimeout(() => setToast(null), 3000);
  };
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
  const [commentMenuId, setCommentMenuId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"all" | "good" | "improve" | "idea">("all");
  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string; openAt: string } | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [likeCountMap, setLikeCountMap] = useState<Record<string, number>>({});
  const [likedSet, setLikedSet] = useState<Set<string>>(new Set());
  const [justLikedId, setJustLikedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!id) return;
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/dashboard"); return; }

      const { data: me } = await supabase.from("profiles")
        .select("role, username, character_emoji, applied_challenge_id").eq("id", user.id).single();
      const myProf = me as { role: string | null; username: string; character_emoji: string | null; applied_challenge_id: string | null } | null;
      const role = myProf?.role ?? null;
      setMyUserId(user.id);
      setMyRole(role);
      setMyProfile(myProf ? { username: myProf.username, character_emoji: myProf.character_emoji } : null);

      const [{ data: sub }, { data: cmts }] = await Promise.all([
        supabase.from("submissions")
          .select("id, user_id, mission_id, week_number, reel_url, comment, created_at, status, points_earned, challenge_id, profiles(username, character_emoji, instagram_handle, role)")
          .eq("id", id)
          .single(),
        supabase.from("comments")
          .select("id, content, created_at, user_id, author_name, author_emoji, author_role, template_type, is_best, parent_comment_id")
          .eq("submission_id", id)
          .order("created_at", { ascending: true }),
      ]);

      if (!sub) { router.replace("/dashboard"); return; }

      // 어드민이 아닌 경우, 본인 기수 제출물만 접근 허용
      const subChalId = (sub as unknown as { challenge_id: string | null }).challenge_id;
      if (role !== "admin" && subChalId && myProf?.applied_challenge_id !== subChalId) {
        router.replace("/dashboard");
        return;
      }

      const loadedComments = (cmts as Comment[]) ?? [];
      const commentIds = loadedComments.map(c => c.id);
      if (commentIds.length > 0) {
        const { data: likesData } = await supabase
          .from("comment_likes")
          .select("comment_id, user_id")
          .in("comment_id", commentIds);
        const countMap: Record<string, number> = {};
        const liked = new Set<string>();
        for (const like of likesData ?? []) {
          countMap[like.comment_id] = (countMap[like.comment_id] ?? 0) + 1;
          if (like.user_id === user.id) liked.add(like.comment_id);
        }
        setLikeCountMap(countMap);
        setLikedSet(liked);
      }

      const s = sub as unknown as Submission;
      setSubmission(s);
      setComments(loadedComments);
      setLoading(false);

      // Mark all notifications for this submission as read and refresh Sidebar
      supabase.from("notifications")
        .update({ is_read: true })
        .eq("user_id", user.id)
        .eq("submission_id", id)
        .then(() => { window.dispatchEvent(new Event("refresh-notifications")); });
    };
    load();
  }, [id, router]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [comments]);

  // 댓글 실시간 구독
  useEffect(() => {
    if (!id) return;
    let ignore = false;
    const channel = supabase
      .channel(`sub-comments-${id}-${Date.now()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "comments", filter: `submission_id=eq.${id}` },
        (payload) => {
          if (ignore) return;
          const c = payload.new as Comment;
          setComments(prev => prev.some(x => x.id === c.id) ? prev : [...prev, c]);
        }
      )
      .subscribe();
    return () => { ignore = true; supabase.removeChannel(channel); };
  }, [id]);

  useEffect(() => {
    if (!commentMenuId) return;
    const close = () => setCommentMenuId(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [commentMenuId]);

  const canComment = !!myUserId;
  const canDeleteSub = !!myUserId && !!submission && (myUserId === submission.user_id || myRole === "admin");

  const handleDeleteSubmission = async () => {
    if (!submission) return;
    await supabase.from("submissions").delete().eq("id", submission.id);
    router.push("/feed");
  };

  const addPoints = (userId: string, delta: number) => addPointsSafely(supabase, userId, delta);

  const handleSetBest = async (commentId: string) => {
    if (!submission || !myUserId || myUserId !== submission.user_id) return;

    const prevBest = comments.find(c => c.is_best);
    const isUnsetting = prevBest?.id === commentId;

    if (isUnsetting) {
      const { error } = await supabase.from("comments").update({ is_best: false }).eq("id", commentId);
      if (error) { showToast("저장에 실패했습니다", "err"); return; }
      // 포인트 롤백
      if (prevBest.user_id !== myUserId) await addPoints(prevBest.user_id, -30);
      await addPoints(myUserId, -20);
      setComments(prev => prev.map(c => ({ ...c, is_best: false })));
      showToast("베스트 피드백이 취소되었습니다");
      return;
    }

    // 기존 베스트가 있으면 해제 + 댓글 작성자 포인트 차감
    if (prevBest) {
      const { error } = await supabase.from("comments").update({ is_best: false }).eq("id", prevBest.id);
      if (error) { showToast("저장에 실패했습니다", "err"); return; }
      if (prevBest.user_id !== myUserId) await addPoints(prevBest.user_id, -30);
    }

    const { error } = await supabase.from("comments").update({ is_best: true }).eq("id", commentId);
    if (error) { showToast("저장에 실패했습니다", "err"); return; }

    const bestComment = comments.find(c => c.id === commentId);
    if (bestComment) {
      // 댓글 작성자 +30P
      if (bestComment.user_id !== myUserId) await addPoints(bestComment.user_id, 30);
      // 선정자(제출자)는 첫 선정 시에만 +20P
      if (!prevBest) await addPoints(myUserId, 20);
      // 알림
      if (bestComment.user_id !== myUserId) {
        supabase.from("notifications").insert({
          user_id: bestComment.user_id,
          type: "best_feedback",
          submission_id: submission.id,
          sender_name: myProfile?.username ?? null,
          is_read: false,
        }).then(() => {});
        fetch("/api/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_id: bestComment.user_id,
            title: "🏆 베스트 피드백으로 선정되었어요!",
            body: `${myProfile?.username ?? "누군가"}님이 내 피드백을 베스트로 선정했어요`,
            url: `/submissions/${submission.id}`,
          }),
        }).catch(() => {});
      }
    }

    setComments(prev => prev.map(c => ({ ...c, is_best: c.id === commentId })));
    showToast(prevBest ? "베스트 피드백 변경! 🏆" : "베스트 피드백 선정! 🏆 +20P");
  };

  const handleDeleteComment = async (commentId: string) => {
    const deletingComment = comments.find(c => c.id === commentId);
    await supabase.from("comments").delete().eq("id", commentId);
    setComments(prev => prev.filter(c => c.id !== commentId));
    setCommentMenuId(null);

    // 베스트 피드백으로 선정됐던 댓글이면, 삭제 주체와 무관하게 지급된 포인트를 롤백
    if (deletingComment?.is_best && submission) {
      if (deletingComment.user_id !== submission.user_id) {
        await addPoints(deletingComment.user_id, -30);
      }
      await addPoints(submission.user_id, -20);
    }

    // 내 댓글이고 해당 제출물에 내 댓글이 이게 유일했으면 포인트 롤백
    if (deletingComment?.user_id === myUserId && myUserId !== submission?.user_id) {
      const myCommentsOnSub = comments.filter(c => c.user_id === myUserId && c.id !== commentId);
      if (myCommentsOnSub.length === 0) {
        await addPoints(myUserId, -30);
      }
    }
  };

  const handleReply = async (parentAuthorName: string | null) => {
    if (!replyText.trim() || !myUserId || !submission || sendingReply) return;
    setSendingReply(true);
    try {
      const { data: inserted } = await supabase.from("comments").insert({
        submission_id: submission.id,
        user_id: myUserId,
        content: replyText.trim(),
        template_type: null,
        author_name: myProfile?.username ?? null,
        author_emoji: myProfile?.character_emoji ?? null,
        author_role: myRole ?? null,
        parent_comment_id: replyingTo?.id ?? null,
      }).select("id").single();

      const parentComment = comments.find(c => c.id === (replyingTo?.openAt ?? replyingTo?.id));
      if (inserted && parentComment && parentComment.user_id !== myUserId) {
        supabase.from("notifications").insert({
          user_id: parentComment.user_id,
          type: "reply",
          submission_id: submission.id,
          comment_id: (inserted as { id: string }).id,
          sender_name: myProfile?.username ?? null,
          is_read: false,
        }).then(() => {});
        fetch("/api/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_id: parentComment.user_id,
            title: `${myProfile?.username ?? "누군가"}님이 답글을 달았어요 💬`,
            body: replyText.trim().slice(0, 80),
            url: `/submissions/${submission.id}`,
          }),
        }).catch(() => {});
      }

      setReplyText("");
      setReplyingTo(null);
    } catch {
      showToast("답글 전송에 실패했어요.", "err");
    } finally {
      setSendingReply(false);
    }
  };

  const handleLike = async (commentId: string) => {
    if (!myUserId) return;
    const isLiked = likedSet.has(commentId);
    setLikedSet(prev => { const n = new Set(prev); isLiked ? n.delete(commentId) : n.add(commentId); return n; });
    setLikeCountMap(prev => ({ ...prev, [commentId]: Math.max(0, (prev[commentId] ?? 0) + (isLiked ? -1 : 1)) }));
    if (!isLiked) {
      setJustLikedId(commentId);
      setTimeout(() => setJustLikedId(null), 350);
    }
    if (isLiked) {
      await supabase.from("comment_likes").delete().eq("comment_id", commentId).eq("user_id", myUserId);
    } else {
      await supabase.from("comment_likes").insert({ comment_id: commentId, user_id: myUserId });
      const targetComment = comments.find(c => c.id === commentId);
      if (targetComment && targetComment.user_id !== myUserId && submission) {
        supabase.from("notifications").insert({
          user_id: targetComment.user_id,
          type: "like",
          submission_id: submission.id,
          comment_id: commentId,
          sender_name: myProfile?.username ?? null,
          is_read: false,
        }).then(() => {});
      }
    }
  };

  const handleTemplate = (t: TemplateType) => {
    setTemplate(t);
    const prefix = TEMPLATE_LABELS[t].prefix;
    setNewComment(prev => {
      const stripped = Object.values(TEMPLATE_LABELS).reduce((s, l) => s.startsWith(l.prefix) ? s.slice(l.prefix.length) : s, prev);
      return prefix + stripped;
    });
  };

  const handleSend = async () => {
    if (!newComment.trim() || newComment.trim().length < 250 || !myUserId || !submission || sending) return;
    setSending(true);
    try {
      const isOwnSubmission = myUserId === submission.user_id;

      const { data: inserted, error } = await supabase.from("comments").insert({
        submission_id: submission.id,
        user_id: myUserId,
        content: newComment.trim(),
        template_type: template ?? null,
        author_name: myProfile?.username ?? null,
        author_emoji: myProfile?.character_emoji ?? null,
        author_role: myRole ?? null,
      }).select("id, content, created_at, user_id, author_name, author_emoji, author_role, template_type").single();
      if (error) throw error;

      if (!isOwnSubmission && myRole !== "admin") {
        const weekStart = getWeekStart().toISOString();
        const [{ count: existingCount }, { data: weekCommentData }, { data: profData }] = await Promise.all([
          supabase.from("comments").select("id", { count: "exact", head: true }).eq("submission_id", submission.id).eq("user_id", myUserId).is("parent_comment_id", null),
          supabase.from("comments").select("submission_id").eq("user_id", myUserId).gte("created_at", weekStart).is("parent_comment_id", null),
          supabase.from("profiles").select("total_points").eq("id", myUserId).single(),
        ]);
        const currentPoints = ((profData as any)?.total_points ?? 0);
        const isFirstFeedback = (existingCount ?? 1) <= 1;
        const uniqueWeekCount = new Set(((weekCommentData as { submission_id: string }[]) ?? []).map(c => c.submission_id)).size;
        const awardCredit = isFirstFeedback && uniqueWeekCount > 0 && uniqueWeekCount % 5 === 0;

        if (isFirstFeedback) {
          const prevLevel = getLevel(currentPoints);
          const newPoints = await addPointsSafely(supabase, myUserId, 30);
          const newLevel = getLevel(newPoints);
          if (newLevel > prevLevel) setLevelUpLevel(newLevel);
        }
        if (awardCredit) await addCreditsSafely(supabase, myUserId, 1);
        if (awardCredit) {
          try {
            await supabase.from("credit_logs").insert({ user_id: myUserId, delta: 1, reason: "feedback_reward", meta: { feedback_count: uniqueWeekCount, submission_id: submission.id } });
          } catch { /* ignore */ }
        }

        fireConfetti();
        if (isFirstFeedback && awardCredit) showToast("피드백 완료! +30P 🎉 타미 피드백 티켓 +1 🎫");
        else if (awardCredit) showToast("타미 피드백 티켓 획득! 🎫");
        else if (isFirstFeedback) showToast("피드백 완료! +30P 🎉");
      }

      // 로컬 추가 없음 — realtime 구독이 처리 (중복 방지)
      setNewComment("");

      try {
        if (myUserId !== submission.user_id) {
          await supabase.from("notifications").insert({
            user_id: submission.user_id,
            type: "feedback",
            submission_id: submission.id,
            comment_id: (inserted as { id: string }).id,
            sender_name: myProfile?.username ?? null,
            is_read: false,
          });
          fetch("/api/push/send", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              user_id: submission.user_id,
              title: `${myProfile?.username ?? "누군가"}님이 피드백을 남겼어요 💬`,
              body: newComment.trim().slice(0, 80),
              url: `/submissions/${submission.id}`,
            }),
          }).catch(() => {});
        }
      } catch { /* ignore */ }

      try {
        const adminId = process.env.NEXT_PUBLIC_ADMIN_USER_ID;
        if (myRole !== "admin" && adminId) {
          await supabase.from("notifications").insert({
            user_id: adminId,
            type: "new_comment",
            submission_id: submission.id,
            comment_id: (inserted as { id: string }).id,
            sender_name: myProfile?.username ?? null,
            is_read: false,
          });
        }
      } catch { /* ignore */ }
    } catch {
      showToast("피드백 전송에 실패했어요. 다시 시도해주세요.", "err");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="app-layout">
        <div className="app-body">
          <Sidebar onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />
          <main className="main-content">
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {[120, 300].map((h, i) => (
                <div key={i} className="card" style={{ height: `${h}px`, background: "var(--md-surface-2)" }} />
              ))}
            </div>
          </main>
        </div>
        <MobileTabBar activePage="profile" />
      </div>
    );
  }

  if (!submission) return null;

  const submitterEmoji = submission.profiles?.character_emoji ?? getDefaultEmoji(submission.user_id);
  const isMain = submission.mission_id === null;
  const weekLabel = submission.week_number ? `${submission.week_number}주차` : "-";
  const typeLabel = isMain ? "메인" : "서브";
  const pts = submission.points_earned ?? 0;

  return (
    <div className="app-layout">
      <div className="app-body">
        <Sidebar onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />
        <main className="main-content">
          <div style={{ maxWidth: 480, margin: "0 auto", width: "100%" }}>

          {/* ── 상단 카드 + embed ── */}
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "20px 22px 16px" }}>
              <button
                onClick={() => router.back()}
                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--md-on-surface-variant)", fontSize: "13px", display: "flex", alignItems: "center", gap: "4px", padding: "0 0 12px 0", marginBottom: "4px" }}
              >
                <i className="ti ti-arrow-left" style={{ fontSize: "14px" }} />
                돌아가기
              </button>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
                <div className="card-title" style={{ margin: 0 }}>
                  <div className="card-title-bar" />
                  <i className="ti ti-player-play" />
                  콘텐츠 상세
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: "12px", color: "var(--md-on-surface-variant)", background: "var(--md-surface-2)", borderRadius: "6px", padding: "3px 10px" }}>
                    {weekLabel} · {typeLabel}
                  </span>
                  {canDeleteSub && (
                    <button onClick={() => setDeleteConfirm(true)} style={{
                      background: "var(--md-error-container)", color: "var(--md-error)",
                      border: "1px solid #F5C6C6", borderRadius: "var(--md-shape-xs)",
                      padding: "6px 12px", fontSize: 12, fontWeight: 600,
                      display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer",
                    }}>
                      <i className="ti ti-trash" style={{ fontSize: 13 }} />
                      삭제
                    </button>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: submission.comment ? "10px" : 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <div style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--md-primary-container)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <EmojiAvatar emoji={submission.profiles?.character_emoji ?? ""} userId={submission.user_id} size={28} />
                  </div>
                  <div>
                    <div style={{ fontSize: "13px", fontWeight: 600, color: "var(--md-on-surface)" }}>
                      {submission.profiles?.username ?? "-"}
                    </div>
                    <div style={{ fontSize: "11px", color: "var(--md-outline)" }}>
                      {parseDbDate(submission.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
                    </div>
                  </div>
                </div>
                {pts > 0 && <span className="badge badge-success">+{pts}P 획득</span>}
              </div>

              {submission.comment && (
                <p style={{ fontSize: "13px", color: "var(--md-on-surface-variant)", margin: 0, padding: "4px 2px", lineHeight: 1.7, whiteSpace: "pre-wrap" }}>
                  {submission.comment}
                </p>
              )}
            </div>

            {submission.reel_url.includes("instagram.com") && (
              <InstagramEmbed url={submission.reel_url} />
            )}
          </div>

          {/* ── 타미 피드백 강조 ── */}
          {comments.filter(c => c.author_role === "admin" && !c.parent_comment_id).length > 0 && (
            <div className="card" style={{ marginTop: 16, borderLeft: "4px solid #534AB7", padding: "16px 18px" }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#534AB7", marginBottom: 10 }}>
                🎥 타미 피드백
              </div>
              {comments
                .filter(c => c.author_role === "admin" && !c.parent_comment_id)
                .map(c => (
                  <p key={c.id} style={{ fontSize: 13, color: "var(--md-on-surface)", margin: 0, lineHeight: 1.7, whiteSpace: "pre-wrap" }}>
                    {c.content}
                  </p>
                ))}
            </div>
          )}

          {/* ── 피드백 카드 ── */}
          <div className="card" style={{ marginTop: 24 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
              <div className="card-title" style={{ margin: 0 }}>
                <div className="card-title-bar" />
                <i className="ti ti-message" />
                피드백
              </div>
              <span style={{ fontSize: "12px", color: "var(--md-outline)" }}>{comments.length}개</span>
            </div>

            {/* ── 탭 필터 ── */}
            <div style={{ display: "flex", background: "#F4F3FF", borderRadius: 10, padding: 3, marginBottom: 14 }}>
              {(["all", "good", "improve", "idea"] as const).map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  style={{
                    flex: 1, padding: "6px 4px", borderRadius: 8,
                    fontSize: 12, fontWeight: 600,
                    background: activeTab === tab ? "#534AB7" : "transparent",
                    color: activeTab === tab ? "#fff" : "#6B6990",
                    border: "none", cursor: "pointer", transition: "all 0.15s",
                    fontFamily: "inherit",
                  }}
                >
                  {tab === "all" ? "전체" : tab === "good" ? "👍 잘한 점" : tab === "improve" ? "🎯 개선점" : "💡 아이디어"}
                </button>
              ))}
            </div>

            {(() => {
              const topLevel = [...comments]
                .filter(c => !c.parent_comment_id && (activeTab === "all" || c.template_type === activeTab))
                .sort((a, b) => (b.is_best ? 1 : 0) - (a.is_best ? 1 : 0));

              const repliesByParent = comments.reduce<Record<string, Comment[]>>((acc, c) => {
                if (!c.parent_comment_id) return acc;
                (acc[c.parent_comment_id] ??= []).push(c);
                return acc;
              }, {});

              if (topLevel.length === 0) return (
                <div style={{ textAlign: "center", padding: "24px 0", color: "var(--md-outline)", fontSize: "13px" }}>
                  {activeTab === "all" ? "아직 피드백이 없어요" : "해당 유형의 피드백이 없어요"}
                </div>
              );

              const renderComment = (c: Comment, isReply: boolean, parentAuthorName?: string, topLevelId?: string) => {
                const isAdmin = c.author_role === "admin";
                const isOwn = c.user_id === myUserId;
                const isBest = c.is_best;
                const isOwner = myUserId === submission?.user_id;
                const canDeleteComment = c.user_id === myUserId || myRole === "admin";
                const canSelectBest = isOwner && !isOwn && !isAdmin && !isReply;
                const isReplyOpen = replyingTo?.openAt === c.id;
                const avatarSize = isReply ? 24 : 32;

                return (
                  <div style={{
                    display: "flex", gap: 10, alignItems: "flex-start",
                    padding: isReply ? "7px 4px" : "10px 4px",
                    background: isBest ? "#FFFBF0" : "transparent",
                    borderRadius: isBest ? 10 : 0,
                  }}>
                    {/* 아바타 */}
                    <div style={{
                      width: avatarSize, height: avatarSize, borderRadius: "50%",
                      overflow: "hidden", flexShrink: 0,
                      background: isOwn ? "#EEEDFE" : "var(--md-surface-2)",
                      boxShadow: isBest ? "0 0 0 2px #F0B429" : (isAdmin || isOwn) ? "0 0 0 2px #534AB7" : "none",
                    }}>
                      <EmojiAvatar emoji={c.author_emoji ?? ""} userId={c.user_id} size={avatarSize} />
                    </div>

                    {/* 본문 */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: isReply ? 12 : 13, lineHeight: 1.55, color: "var(--md-on-surface)" }}>
                        <span style={{ fontWeight: 700, marginRight: 5 }}>{c.author_name ?? "알 수 없음"}</span>
                        {isAdmin && (
                          <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 5px", borderRadius: 4, background: "#534AB7", color: "#fff", marginRight: 4, display: "inline-block" }}>관리자</span>
                        )}
                        {!isReply && c.template_type && TEMPLATE_STYLE[c.template_type] && (
                          <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 5px", borderRadius: 4, marginRight: 4, display: "inline-block", background: TEMPLATE_STYLE[c.template_type].bg, color: TEMPLATE_STYLE[c.template_type].color }}>
                            {TEMPLATE_STYLE[c.template_type].label}
                          </span>
                        )}
                        {isReply && parentAuthorName && (
                          <span style={{ fontSize: 11, color: "#8E8E8E", display: "block", marginBottom: 1 }}>↩ {parentAuthorName}</span>
                        )}
                        <span style={{ wordBreak: "break-word" }}>{isReply ? stripReplyMention(stripPrefix(c.content, c.template_type)) : stripPrefix(c.content, c.template_type)}</span>
                        {isBest && <span style={{ fontSize: 10, fontWeight: 700, color: "#BA7517", marginLeft: 6 }}>🏆 베스트</span>}
                      </div>

                      {/* 줄2: 시간 · 답글달기 · 베스트선정 · 삭제 */}
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11, color: "#8E8E8E", fontWeight: 600 }}>{timeAgo(c.created_at)}</span>
                        <button
                          onClick={() => { setReplyingTo(isReplyOpen ? null : { id: topLevelId ?? c.id, name: c.author_name ?? "", openAt: c.id }); setReplyText(""); }}
                          style={{ fontSize: 11, color: "#8E8E8E", fontWeight: 600, background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit" }}
                        >
                          답글달기
                        </button>
                        {canSelectBest && (
                          <button
                            onClick={() => handleSetBest(c.id)}
                            style={{ fontSize: 11, color: "#BA7517", fontWeight: 600, background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit" }}
                          >
                            {isBest ? "베스트 취소" : "베스트 선정"}
                          </button>
                        )}
                        {canDeleteComment && (
                          <button
                            onClick={() => handleDeleteComment(c.id)}
                            style={{ fontSize: 11, color: "#A32D2D", fontWeight: 600, background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit" }}
                          >
                            삭제
                          </button>
                        )}
                      </div>

                      {/* 답글 입력창 */}
                      {isReplyOpen && (
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                          <div style={{ width: 24, height: 24, borderRadius: "50%", overflow: "hidden", flexShrink: 0, background: "#EEEDFE" }}>
                            <EmojiAvatar emoji={myProfile?.character_emoji ?? ""} userId={myUserId ?? ""} size={24} />
                          </div>
                          <textarea
                            autoFocus
                            rows={1}
                            value={replyText}
                            onChange={e => { setReplyText(e.target.value); e.target.style.height = "auto"; e.target.style.height = e.target.scrollHeight + "px"; }}
                            onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); handleReply(replyingTo?.name ?? null); } }}
                            placeholder={`${replyingTo?.name ?? ""} 에게 답글 달기...`}
                            style={{
                              flex: 1, border: "none",
                              borderBottom: "1px solid var(--md-outline-variant)",
                              background: "transparent", fontSize: 12,
                              padding: "4px 0", outline: "none", fontFamily: "inherit",
                              color: "var(--md-on-surface)", resize: "none",
                              overflow: "hidden", lineHeight: 1.5,
                            }}
                          />
                          <button
                            onClick={(e) => { e.stopPropagation(); handleReply(replyingTo?.name ?? null); }}
                            disabled={!replyText.trim() || sendingReply}
                            style={{ fontSize: 13, fontWeight: 700, color: (replyText.trim() && !sendingReply) ? "#534AB7" : "#C7C7C7", background: "none", border: "none", padding: 0, cursor: (replyText.trim() && !sendingReply) ? "pointer" : "default", fontFamily: "inherit" }}
                          >
                            {sendingReply ? "..." : "게시"}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* 우측 아이콘 (답글엔 표시 안 함) */}
                    {!isAdmin && !isReply && (
                      isBest ? (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0, gap: 1 }}>
                          <span style={{ fontSize: 14 }}>🏆</span>
                          <span style={{ fontSize: 9, color: "#BA7517", fontWeight: 700 }}>선정됨</span>
                        </div>
                      ) : (
                        <button
                          onClick={(e) => { e.stopPropagation(); handleLike(c.id); }}
                          style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0, gap: 2, background: "none", border: "none", padding: "2px 0", cursor: myUserId ? "pointer" : "default" }}
                        >
                          <i className="ti ti-heart"
                            style={{
                              fontSize: 20,
                              color: likedSet.has(c.id) ? "#ED4956" : "#C7C7C7",
                              display: "block",
                              WebkitTextStroke: likedSet.has(c.id) ? "0.5px #ED4956" : "none",
                              transform: justLikedId === c.id ? "scale(1.4)" : "scale(1)",
                              transition: "transform 0.15s cubic-bezier(.36,.07,.19,.97), color 0.15s ease",
                            }}
                          />
                          <span style={{
                            fontSize: 10, fontWeight: 600, lineHeight: 1,
                            color: likedSet.has(c.id) ? "#ED4956" : "#B0B0B0",
                            minWidth: 12, textAlign: "center",
                            transition: "color 0.15s ease",
                          }}>
                            {likeCountMap[c.id] ?? 0}
                          </span>
                        </button>
                      )
                    )}
                  </div>
                );
              };

              return (
                <div style={{ marginBottom: 16 }}>
                  {topLevel.map((c, idx) => {
                    const childReplies = repliesByParent[c.id] ?? [];
                    return (
                      <div key={c.id}>
                        {idx > 0 && <div style={{ height: 1, background: "#F0EFFA", margin: "0 0 0 42px" }} />}
                        {renderComment(c, false)}
                        {childReplies.map(r => (
                          <div key={r.id} style={{ paddingLeft: 42 }}>
                            <div style={{ height: 1, background: "#F0EFFA" }} />
                            {renderComment(r, true, c.author_name ?? undefined, c.id)}
                          </div>
                        ))}
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>
              );
            })()}

            {canComment && (
              <div style={{ borderTop: comments.length > 0 ? "1px solid var(--md-outline-variant)" : "none", paddingTop: comments.length > 0 ? "14px" : 0 }}>
                <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
                  {(["good", "improve", "idea"] as TemplateType[]).map(t => (
                    <button
                      key={t}
                      className={`template-btn${template === t ? " active" : ""}`}
                      onClick={() => handleTemplate(t)}
                    >
                      {TEMPLATE_LABELS[t].icon} {TEMPLATE_LABELS[t].label}
                    </button>
                  ))}
                </div>
                <div style={{ background: "#F5F4FF", borderRadius: 8, padding: "8px 10px", marginBottom: 8, fontSize: 11, color: "#6B6990", lineHeight: 1.7 }}>
                  <div style={{ fontWeight: 700, color: "#534AB7", marginBottom: 2 }}>💬 좋은 피드백이란?</div>
                  <div>• 최소 <b>250자</b> 이상의 구체적인 내용을 작성해주세요</div>
                  <div>• "좋아요!", "화이팅!" 등 단순 응원보다는 구체적인 의견을 나눠주세요</div>
                </div>
                <div style={{ display: "flex", gap: "8px", alignItems: "flex-end" }}>
                  <textarea
                    style={{
                      flex: 1, minHeight: "80px", maxHeight: "280px", resize: "none",
                      background: "var(--md-surface-1)",
                      border: "1.5px solid var(--md-outline-variant)",
                      borderRadius: "var(--md-shape-sm)",
                      padding: "10px 12px", fontSize: "13px",
                      outline: "none", fontFamily: "inherit", lineHeight: 1.5,
                    }}
                    placeholder="구체적인 피드백을 남겨주세요 (최소 250자)"
                    value={newComment}
                    onChange={e => setNewComment(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSend(); }}
                  />
                  <button
                    className="btn-primary"
                    style={{ padding: "10px 20px", flexShrink: 0, width: "auto", opacity: newComment.trim().length < 250 || sending ? 0.5 : 1 }}
                    onClick={handleSend}
                    disabled={sending || newComment.trim().length < 250}
                  >
                    전송
                  </button>
                </div>
                <div style={{ textAlign: "right", fontSize: 11, color: newComment.trim().length >= 250 ? "var(--md-success)" : "var(--md-outline)", marginTop: 4 }}>
                  {newComment.trim().length}자 {newComment.trim().length < 250 && `(${250 - newComment.trim().length}자 더 필요)`}
                </div>
              </div>
            )}
          </div>

          </div>
        </main>
      </div>
      <MobileTabBar activePage="profile" />
      {deleteConfirm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center" }} onClick={() => setDeleteConfirm(false)}>
          <div style={{ background: "#fff", borderRadius: 16, padding: "24px 22px", maxWidth: 320, width: "90%", boxShadow: "0 8px 32px rgba(0,0,0,0.15)" }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 16, fontWeight: 800, color: "var(--md-on-surface)", marginBottom: 8 }}>콘텐츠 삭제</div>
            <div style={{ fontSize: 13, color: "var(--md-outline)", marginBottom: 20 }}>정말 삭제할까요? 되돌릴 수 없어요.</div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setDeleteConfirm(false)} style={{ flex: 1, padding: "10px", borderRadius: 10, fontSize: 14, fontWeight: 600, background: "var(--md-surface-1)", border: "0.5px solid var(--md-outline-variant)", color: "var(--md-on-surface-variant)", cursor: "pointer" }}>
                취소
              </button>
              <button onClick={handleDeleteSubmission} style={{ flex: 1, padding: "10px", borderRadius: 10, fontSize: 14, fontWeight: 700, background: "var(--md-error)", color: "#fff", border: "none", cursor: "pointer" }}>
                삭제
              </button>
            </div>
          </div>
        </div>
      )}
      <CreditModal
        isOpen={creditModalOpen}
        onClose={() => setCreditModalOpen(false)}
        creditCount={creditModalData?.creditCount ?? 0}
        userId={creditModalData?.userId ?? ""}
        mySubmissions={creditModalData?.mySubs ?? []}
        onSuccess={() => setCreditModalOpen(false)}
        showToast={showToast}
      />
      {levelUpLevel && (
        <LevelUpModal level={levelUpLevel} onClose={() => setLevelUpLevel(null)} />
      )}
      {toast && <div className={`toast${toast.err ? " toast-err" : ""}`}>{toast.msg}</div>}
    </div>
  );
}
