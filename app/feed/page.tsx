"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import MobileTabBar from "@/components/MobileTabBar";
import CreditModal, { type MySub } from "@/components/CreditModal";
import { supabase } from "@/utils/supabase/client";
import EmojiAvatar from "@/components/EmojiAvatar";
import { getDefaultEmoji } from "@/lib/emoji";
import { timeAgo, getWeekStart, getLevel, parseDbDate } from "@/lib/utils";
import { addPoints as addPointsSafely, addCredits as addCreditsSafely } from "@/lib/points";
import LevelUpModal from "@/components/LevelUpModal";
import confetti from "canvas-confetti";

type CreditOpenData = { creditCount: number; userId: string; mySubs: MySub[] };

const CARD_COLORS = [
  "linear-gradient(135deg,#534AB7,#7B6FD4)",
  "linear-gradient(135deg,#1D9E75,#3BAE88)",
  "linear-gradient(135deg,#BA7517,#EF9F27)",
  "linear-gradient(135deg,#D4537E,#FF8FAB)",
  "linear-gradient(135deg,#2D7DD2,#5BA4E5)",
];

type Profile = {
  id: string;
  username: string;
  instagram_handle: string;
  login_id: string;
  total_points: number;
  current_streak: number | null;
  role: string | null;
  character_emoji: string | null;
  credit_count: number;
};

type Comment = {
  id: string;
  content: string;
  author_name: string | null;
  author_emoji: string | null;
  author_role: string | null;
  template_type: string | null;
  created_at: string;
  user_id: string;
};

type Submission = {
  id: string;
  user_id: string;
  reel_url: string;
  title: string | null;
  week_number: number | null;
  created_at: string;
  username: string;
  character_emoji: string | null;
  comments: Comment[];
};

type RawSub = {
  id: string; user_id: string; reel_url: string; title: string | null; week_number: number | null; created_at: string;
  profiles: { username: string; character_emoji: string | null } | null;
};

const PAGE_SIZE = 15;

type Boost = {
  id: string;
  user_id: string;
  submission_id: string;
  message: string | null;
  created_at: string;
  username: string;
  character_emoji: string | null;
  reel_url: string;
  week_number: number | null;
};

type TemplateType = "good" | "improve" | "idea";

const TEMPLATE_LABELS: Record<TemplateType, { icon: string; label: string; prefix: string }> = {
  good:    { icon: "👍", label: "잘한 점",   prefix: "👍 잘한 점: " },
  improve: { icon: "🎯", label: "개선점",    prefix: "🎯 개선점: " },
  idea:    { icon: "💡", label: "아이디어",  prefix: "💡 아이디어: " },
};

const TEMPLATE_TAG: Record<string, string> = {
  good: "👍", improve: "🎯", idea: "💡",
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

function Shimmer({ height }: { height: number | string }) {
  return <div className="shimmer-box" style={{ height }} />;
}

function LazyEmbedFrame({ url }: { url: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const isInstagram = url.includes("instagram.com");
  const isReel = /instagram\.com\/reels?\//.test(url);
  // 실제 이미지가 로드되기 전까지의 기본 비율 추정치 — 릴스는 세로 영상, 게시물은 대체로 4:5
  const [aspectRatio, setAspectRatio] = useState(isReel ? 9 / 16 : 4 / 5);
  const thumbnailSrc = `/api/instagram-thumbnail?url=${encodeURIComponent(url)}`;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setVisible(true); obs.disconnect(); } },
      { rootMargin: "200px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  if (!isInstagram) return null;

  // 클릭 시 인스타그램으로 이동은 이 컴포넌트를 감싸는 부모의 클릭 오버레이가 처리함
  return (
    <div ref={ref} style={{ width: "100%", aspectRatio, position: "relative", overflow: "hidden", background: "#f4f3ff" }}>
      <Shimmer height="100%" />
      {visible && !imgFailed && (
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
      {visible && imgFailed && (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, color: "#534AB7", fontWeight: 700, fontSize: 13 }}>
          <i className="ti ti-brand-instagram" style={{ fontSize: 16, color: "#E1306C" }} />
          인스타에서 보기
        </div>
      )}
    </div>
  );
}

export default function FeedPage() {
  const router = useRouter();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [feedbackCount, setFeedbackCount] = useState(0);
  const [boosts, setBoosts] = useState<Boost[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [myFeedbackSet, setMyFeedbackSet] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [levelUpLevel, setLevelUpLevel] = useState<number | null>(null);

  const [filter, setFilter] = useState<"all" | "unfed" | "admin">("all");
  const [subOffset, setSubOffset] = useState(PAGE_SIZE);
  const [hasMoreSubs, setHasMoreSubs] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const challengeIdRef = useRef<string | null>(null);
  const uidRef = useRef<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const [modalSub, setModalSub] = useState<Submission | null>(null);
  const [template, setTemplate] = useState<TemplateType | null>(null);
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditModalData, setCreditModalData] = useState<CreditOpenData | null>(null);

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

  useEffect(() => {
    try { localStorage.setItem("lastFeedVisit", Date.now().toString()); } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    setLoadError(false);
    setLoading(true);
    const load = async () => {
      try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      const uid = user.id;

      const { data: me } = await supabase
        .from("profiles")
        .select("id, username, instagram_handle, login_id, total_points, current_streak, role, character_emoji, credit_count, applied_challenge_id")
        .eq("id", uid)
        .single();
      if (!me) { router.replace("/login"); return; }
      setProfile(me as Profile);

      const weekStart = getWeekStart().toISOString();

      const challengeId = (me as any)?.applied_challenge_id ?? null;
      challengeIdRef.current = challengeId;
      uidRef.current = uid;

      const [
        { data: myWeekComments },
        { data: rawBoosts },
        { data: rawSubs },
        { data: myComments },
        { data: chalSubIds },
      ] = await Promise.all([
        supabase.from("comments")
          .select("id, submission_id")
          .eq("user_id", uid)
          .gte("created_at", weekStart)
          .is("parent_comment_id", null)
          .limit(50),
        supabase.from("boosts")
          .select("id, user_id, submission_id, message, created_at, submissions(reel_url, week_number, user_id, challenge_id), profiles(username, character_emoji)")
          .eq("is_active", true)
          .gte("created_at", new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString())
          .limit(20),
        (() => {
          let q = supabase.from("submissions")
            .select("id, user_id, reel_url, title, week_number, created_at, profiles(username, character_emoji)")
            .is("mission_id", null)
            .eq("status", "approved")
            .order("created_at", { ascending: false })
            .limit(PAGE_SIZE);
          if (challengeId) q = q.eq("challenge_id", challengeId);
          return q;
        })(),
        supabase.from("comments")
          .select("submission_id")
          .eq("user_id", uid)
          .is("parent_comment_id", null)
          .limit(500),
        challengeId
          ? supabase.from("submissions").select("id").eq("challenge_id", challengeId).is("mission_id", null).eq("status", "approved").limit(500)
          : Promise.resolve({ data: [] }),
      ]);

      type RawBoost = {
        id: string; user_id: string; submission_id: string; message: string | null; created_at: string;
        submissions: { reel_url: string; week_number: number | null; user_id: string; challenge_id: string | null } | null;
        profiles: { username: string; character_emoji: string | null } | null;
      };

      const myCommentedSubIds = new Set(((myComments as { submission_id: string }[]) ?? []).map(c => c.submission_id));
      const seen = new Set<string>();
      const boostList: Boost[] = ((rawBoosts as unknown as RawBoost[]) ?? [])
        .filter(b => {
          if (seen.has(b.submission_id)) return false;
          if (challengeId && b.submissions?.challenge_id !== challengeId) return false;
          if (myCommentedSubIds.has(b.submission_id) && b.user_id !== uid) return false;
          seen.add(b.submission_id);
          return true;
        })
        .map(b => ({
          id: b.id,
          user_id: b.user_id,
          submission_id: b.submission_id,
          message: b.message,
          created_at: b.created_at,
          username: b.profiles?.username ?? "-",
          character_emoji: b.profiles?.character_emoji ?? null,
          reel_url: b.submissions?.reel_url ?? "",
          week_number: b.submissions?.week_number ?? null,
        }));
      setBoosts(boostList);

      const subIds = ((rawSubs as unknown as RawSub[]) ?? []).map(s => s.id);
      const { data: rawComments } = subIds.length > 0
        ? await supabase.from("comments")
            .select("id, content, author_name, author_emoji, author_role, template_type, created_at, user_id, submission_id")
            .in("submission_id", subIds)
            .is("parent_comment_id", null)
            .order("created_at", { ascending: true })
            .limit(300)
        : { data: [] };

      type RawComment = Comment & { submission_id: string };
      const commentMap: Record<string, Comment[]> = {};
      ((rawComments as RawComment[]) ?? []).forEach(c => {
        if (!commentMap[c.submission_id]) commentMap[c.submission_id] = [];
        commentMap[c.submission_id].push(c);
      });

      const subList: Submission[] = ((rawSubs as unknown as RawSub[]) ?? []).map(s => ({
        id: s.id,
        user_id: s.user_id,
        reel_url: s.reel_url,
        title: s.title ?? null,
        week_number: s.week_number,
        created_at: s.created_at,
        username: s.profiles?.username ?? "-",
        character_emoji: s.profiles?.character_emoji ?? null,
        comments: commentMap[s.id] ?? [],
      }));
      setSubmissions(subList);
      setSubOffset(PAGE_SIZE);
      setHasMoreSubs((rawSubs?.length ?? 0) >= PAGE_SIZE);

      const feedSet = new Set<string>(
        ((myComments as { submission_id: string }[]) ?? []).map(c => c.submission_id)
      );
      setMyFeedbackSet(feedSet);

      const myOwnSubIds = new Set(subList.filter(s => s.user_id === uid).map(s => s.id));
      const chalSubIdSet = new Set(((chalSubIds as { id: string }[]) ?? []).map(s => s.id));
      const uniqueFeedbackSubIds = new Set(
        ((myWeekComments as { submission_id: string }[]) ?? [])
          .filter(c => !myOwnSubIds.has(c.submission_id) && (chalSubIdSet.size === 0 || chalSubIdSet.has(c.submission_id)))
          .map(c => c.submission_id)
      );
      const weekFeedbackCount = uniqueFeedbackSubIds.size;
      setFeedbackCount(weekFeedbackCount);

      setLoading(false);
      } catch {
        setLoadError(true);
        setLoading(false);
      }
    };
    load();
  }, [router, retryKey]);


  const loadMoreSubs = useCallback(async () => {
    if (loadingMoreRef.current || !hasMoreSubs) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const uid = uidRef.current;
      const challengeId = challengeIdRef.current;
      if (!uid) return;
      let q = supabase.from("submissions")
        .select("id, user_id, reel_url, title, week_number, created_at, profiles(username, character_emoji)")
        .is("mission_id", null)
        .eq("status", "approved")
        .order("created_at", { ascending: false })
        .range(subOffset, subOffset + PAGE_SIZE - 1);
      if (challengeId) q = q.eq("challenge_id", challengeId);
      const { data: rawSubs } = await q;
      if (!rawSubs || rawSubs.length === 0) { setHasMoreSubs(false); return; }
      const subIds = (rawSubs as unknown as RawSub[]).map(s => s.id);
      const { data: rawComments } = await supabase.from("comments")
        .select("id, content, author_name, author_emoji, author_role, template_type, created_at, user_id, submission_id")
        .in("submission_id", subIds)
        .is("parent_comment_id", null)
        .order("created_at", { ascending: true });
      type RawComment = Comment & { submission_id: string };
      const commentMap: Record<string, Comment[]> = {};
      ((rawComments as RawComment[]) ?? []).forEach(c => {
        if (!commentMap[c.submission_id]) commentMap[c.submission_id] = [];
        commentMap[c.submission_id].push(c);
      });
      const newSubs: Submission[] = (rawSubs as unknown as RawSub[]).map(s => ({
        id: s.id, user_id: s.user_id, reel_url: s.reel_url, title: s.title ?? null,
        week_number: s.week_number, created_at: s.created_at,
        username: s.profiles?.username ?? "-",
        character_emoji: s.profiles?.character_emoji ?? null,
        comments: commentMap[s.id] ?? [],
      }));
      setSubmissions(prev => {
        const existingIds = new Set(prev.map(s => s.id));
        return [...prev, ...newSubs.filter(s => !existingIds.has(s.id))];
      });
      setSubOffset(o => o + PAGE_SIZE);
      if (rawSubs.length < PAGE_SIZE) setHasMoreSubs(false);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMoreSubs, subOffset]);

  // 피드 실시간: 새 댓글 → 해당 카드 댓글 수/미리보기 갱신
  useEffect(() => {
    if (!profile?.id) return;
    const channel = supabase
      .channel(`feed-comments-${profile.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "comments" },
        (payload) => {
          const c = payload.new as Comment & { submission_id: string };
          setSubmissions(prev => prev.map(s =>
            s.id === c.submission_id && !s.comments.some(x => x.id === c.id)
              ? { ...s, comments: [c, ...s.comments] }
              : s
          ));
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile?.id]);

  // 피드 실시간: 새 게시물 → 피드 상단에 추가
  useEffect(() => {
    if (!profile?.id) return;
    const challengeId = (profile as any).applied_challenge_id ?? null;

    const handleNewSub = async (payload: { new: Record<string, unknown> }) => {
      const sub = payload.new as { id: string; user_id: string; reel_url: string; title: string | null; week_number: number | null; created_at: string; status: string; mission_id: string | null; challenge_id: string | null };
      if (sub.status !== "approved" || sub.mission_id !== null) return;
      if (challengeId && sub.challenge_id !== challengeId) return;
      const { data: prof } = await supabase.from("profiles").select("username, character_emoji").eq("id", sub.user_id).single();
      const newSub: Submission = {
        id: sub.id, user_id: sub.user_id, reel_url: sub.reel_url,
        title: sub.title, week_number: sub.week_number, created_at: sub.created_at,
        username: (prof as any)?.username ?? "-",
        character_emoji: (prof as any)?.character_emoji ?? null,
        comments: [],
      };
      setSubmissions(prev => prev.some(s => s.id === newSub.id) ? prev : [newSub, ...prev]);
    };

    const channel = supabase
      .channel(`feed-new-subs-${profile.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "submissions" }, handleNewSub)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "submissions" }, (payload) => {
        if ((payload.old as { status?: string }).status !== "approved") handleNewSub(payload);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile?.id]);

  const handleOpenModal = (sub: Submission) => {
    if (sub.user_id === profile?.id) return;
    setModalSub(sub);
    setTemplate(null);
    setContent("");
  };

  const handleTemplate = (t: TemplateType) => {
    setTemplate(t);
    const prefix = TEMPLATE_LABELS[t].prefix;
    setContent(prev => {
      const stripped = Object.values(TEMPLATE_LABELS).reduce((s, l) => {
        return s.startsWith(l.prefix) ? s.slice(l.prefix.length) : s;
      }, prev);
      return prefix + stripped;
    });
  };

  const handleSend = async () => {
    if (!modalSub || !profile || content.length < 250) return;
    if (modalSub.user_id === profile.id) {
      showToast("본인 콘텐츠에는 피드백을 달 수 없어요", "err");
      setModalSub(null);
      return;
    }
    setSending(true);

    const emoji = profile.character_emoji ?? getDefaultEmoji(profile.id);
    const { error } = await supabase.from("comments").insert({
      submission_id: modalSub.id,
      user_id: profile.id,
      content,
      template_type: template ?? null,
      author_name: profile.username,
      author_emoji: emoji,
    });

    if (error) {
      setSending(false);
      showToast("피드백 전송에 실패했어요. 다시 시도해주세요.", "err");
      return;
    }

    try {
      if (modalSub.user_id !== profile.id) {
        await supabase.from("notifications").insert({
          user_id: modalSub.user_id,
          type: "feedback",
          submission_id: modalSub.id,
          sender_name: profile.username,
          is_read: false,
        });
        fetch("/api/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_id: modalSub.user_id,
            title: `${profile.username ?? "누군가"}님이 피드백을 남겼어요 💬`,
            body: content.trim().slice(0, 80),
            url: `/submissions/${modalSub.id}`,
          }),
        }).catch(() => {});
      }
    } catch { /* no notifications table */ }

    const isFirstFeedback = !myFeedbackSet.has(modalSub.id);
    if (isFirstFeedback) {
      const prevLevel = getLevel(profile.total_points ?? 0);
      const newPoints = await addPointsSafely(supabase, profile.id, 30);
      setProfile(p => p ? { ...p, total_points: newPoints } : p);
      const newLevel = getLevel(newPoints);
      if (newLevel > prevLevel) setLevelUpLevel(newLevel);

      // 로컬 state 대신 DB 직접 조회 — submissions/[id] 페이지와 동일한 기준으로 중복 방지
      const weekStart = getWeekStart().toISOString();
      const { data: weekComments } = await supabase
        .from("comments")
        .select("submission_id")
        .eq("user_id", profile.id)
        .gte("created_at", weekStart)
        .is("parent_comment_id", null);
      const myOwnSubIdSet = new Set(
        submissions.filter(s => s.user_id === profile.id).map(s => s.id)
      );
      const uniqueWeekCount = new Set(
        (weekComments ?? [])
          .filter(c => !myOwnSubIdSet.has(c.submission_id))
          .map(c => c.submission_id)
      ).size;
      setFeedbackCount(uniqueWeekCount);

      const awardCredit = uniqueWeekCount > 0 && uniqueWeekCount % 5 === 0;
      if (awardCredit) {
        const newCredits = await addCreditsSafely(supabase, profile.id, 1);
        try {
          await supabase.from("credit_logs").insert({ user_id: profile.id, delta: 1, reason: "feedback_reward", meta: { feedback_count: uniqueWeekCount } });
        } catch { /* ignore */ }
        setProfile(p => p ? { ...p, credit_count: newCredits } : p);
        showToast("피드백 완료! +30P 🎉 타미 피드백 티켓 +1 🎫");
      } else {
        showToast("피드백 완료! +30P 🎉");
      }
    }

    fireConfetti();

    setMyFeedbackSet(prev => new Set([...prev, modalSub.id]));
    setSending(false);
    setModalSub(null);
  };

  const filtered = filter === "unfed"
    ? submissions.filter(s => !myFeedbackSet.has(s.id) && s.user_id !== profile?.id)
    : filter === "admin"
    ? submissions.filter(s => s.comments.some(c => c.author_role === "admin"))
    : submissions;
  const displayed = filtered;

  // 스크롤 기반 무한 로드 (.main-content + window 둘 다 대응)
  useEffect(() => {
    if (!hasMoreSubs) return;
    const check = () => {
      if (loadingMoreRef.current) return;
      const el = sentinelRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 600) loadMoreSubs();
    };
    const container = document.querySelector(".main-content");
    window.addEventListener("scroll", check, { passive: true });
    if (container) container.addEventListener("scroll", check, { passive: true });
    check();
    return () => {
      window.removeEventListener("scroll", check);
      if (container) container.removeEventListener("scroll", check);
    };
  }, [hasMoreSubs, loadMoreSubs]);

  // "피드백 안함"/"타미 피드백" 필터에서 로드된 항목이 없으면 자동 추가 로드
  useEffect(() => {
    if (filter !== "all" && displayed.length === 0 && hasMoreSubs && !loadingMoreRef.current) {
      loadMoreSubs();
    }
  }, [filter, displayed.length, hasMoreSubs, loadMoreSubs]);

  const displayCount = Math.min(feedbackCount, 10);
  const creditsEarned = Math.floor(feedbackCount / 5);
  const progressPct = (displayCount / 10) * 100;

  if (loading) {
    return (
      <div className="app-layout">
        <div className="app-body">
          <Sidebar activePage="feed" onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />
          <main className="main-content">
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Shimmer height={120} />
              <Shimmer height={80} />
              <Shimmer height={160} />
              <Shimmer height={180} />
            </div>
          </main>
        </div>
        <MobileTabBar activePage="feed" username={(profile as any)?.login_id} />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="app-layout">
        <div className="app-body">
          <Sidebar activePage="feed" onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />
          <main className="main-content">
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 300, gap: 12, textAlign: "center" }}>
              <div style={{ fontSize: 32 }}>😵</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#1C1B2E" }}>콘텐츠를 불러오지 못했어요</div>
              <div style={{ fontSize: 12, color: "#7B79A0" }}>네트워크 상태를 확인하고 다시 시도해주세요</div>
              <button
                onClick={() => setRetryKey(k => k + 1)}
                style={{ marginTop: 4, padding: "10px 24px", borderRadius: 10, fontSize: 13, fontWeight: 700, background: "#534AB7", color: "#fff", border: "none", cursor: "pointer" }}
              >
                다시 시도
              </button>
            </div>
          </main>
        </div>
        <MobileTabBar activePage="feed" username={(profile as any)?.login_id} />
      </div>
    );
  }

  return (
    <div className="app-layout">
      <div className="app-body">
        <Sidebar activePage="feed" onOpenCreditModal={(d) => { setCreditModalData(d); setCreditModalOpen(true); }} />

        <main className="main-content">

          {/* ── 미션 바 ── */}
          <div style={{ background: "#fff", borderRadius: 14, padding: "14px 16px" }}>
            {/* 타이틀 */}
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#1C1B2E" }}>🎯 이번 주 피드백 미션</span>
              {creditsEarned > 0 && (
                <span style={{ fontSize: 10, fontWeight: 700, background: "rgba(255,200,0,0.18)", border: "0.5px solid rgba(255,200,0,0.4)", color: "#A07000", borderRadius: 20, padding: "1px 7px" }}>
                  타미 피드백 티켓 +{creditsEarned}개 획득
                </span>
              )}
            </div>
            {/* 진행 바 */}
            <div style={{ height: 6, background: "#EEEDFE", borderRadius: 3, overflow: "hidden", marginBottom: 8 }}>
              <div style={{ height: "100%", borderRadius: 3, width: `${progressPct}%`, background: "linear-gradient(90deg,#534AB7,#7B6FD4)", transition: "width 0.6s cubic-bezier(0.22,1,0.36,1)" }} />
            </div>
            {/* 상태 텍스트 + N/3 */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: feedbackCount >= 10 ? "var(--md-success)" : "#534AB7" }}>
                {feedbackCount >= 10
                  ? "이번 주 미션 완료! 🎉"
                  : feedbackCount === 0
                  ? "이번 주 미션! 피드백 10개"
                  : `미션 완료까지 ${10 - feedbackCount}개 남았어요 🔥`}
              </div>
              <div style={{ background: feedbackCount >= 10 ? "var(--md-success-container)" : "#EEEDFE", color: feedbackCount >= 10 ? "var(--md-success)" : "#534AB7", fontSize: 12, fontWeight: 800, padding: "4px 10px", borderRadius: 8, flexShrink: 0 }}>
                {displayCount} / 10
              </div>
            </div>
            <div style={{ fontSize: 10, color: "#9997C0", marginTop: 6 }}>
              * 같은 콘텐츠에 피드백을 여러 번 남겨도 미션 카운트는 1개만 올라가요
            </div>
            {/* 타미 피드백 티켓 사용하기 */}
            {(profile?.credit_count ?? 0) > 0 && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: "0.5px solid #F4F3FF", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 11, color: "#7B79A0" }}>🎫 타미 피드백 티켓 {profile?.credit_count}개 보유</span>
                <button
                  onClick={() => {
                    setCreditModalData({
                      creditCount: profile?.credit_count ?? 0,
                      userId: profile?.id ?? "",
                      mySubs: submissions.filter(s => s.user_id === profile?.id).map(s => ({
                        id: s.id, title: s.title, week_number: s.week_number, reel_url: s.reel_url,
                      })),
                    });
                    setCreditModalOpen(true);
                  }}
                  style={{ fontSize: 12, fontWeight: 700, padding: "6px 14px", borderRadius: 8, background: "rgba(255,200,0,0.15)", border: "0.5px solid rgba(255,200,0,0.45)", color: "#A07000", cursor: "pointer" }}
                >
                  사용하기
                </button>
              </div>
            )}
          </div>


          {/* ── 필터 ── */}
          <div style={{ display: "flex", gap: 8, overflowX: "auto", alignItems: "center", flexShrink: 0 }}>
            {(["all", "unfed", "admin"] as const).map(f => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                style={{
                  padding: "7px 16px", borderRadius: 20, fontSize: 13, fontWeight: 600,
                  border: filter === f ? "none" : "0.5px solid #E0DFEE",
                  background: filter === f ? "#534AB7" : "#fff",
                  color: filter === f ? "#fff" : "#7B79A0",
                  cursor: "pointer", transition: "all 0.15s",
                  flexShrink: 0, whiteSpace: "nowrap",
                }}
              >
                {f === "all" ? "전체"
                  : f === "unfed" ? "피드백 안 함"
                  : "타미 피드백"}
              </button>
            ))}
          </div>

          {/* ── 피드 목록 ── */}
          <div style={{ maxWidth: 400, marginLeft: "auto", marginRight: "auto", width: "100%", display: "flex", flexDirection: "column", gap: 14 }}>
          {displayed.length === 0 ? (
            <div style={{ textAlign: "center", padding: "40px 0", color: "var(--md-outline)", fontSize: 14 }}>
              {filter === "unfed" ? "피드백 안 한 콘텐츠가 없어요 🎉"
                : filter === "admin" ? "타미 피드백이 달린 콘텐츠가 없어요"
                : "업로드된 콘텐츠가 없어요"}
            </div>
          ) : displayed.map(sub => {
            const hasFed = myFeedbackSet.has(sub.id);
            const isNew = Date.now() - parseDbDate(sub.created_at).getTime() < 86400000;
            const isMe = sub.user_id === profile?.id;
            // 타미(관리자) 피드백이 있으면 미리보기에서 최상단으로
            const recentComments = [...sub.comments]
              .sort((a, b) => (b.author_role === "admin" ? 1 : 0) - (a.author_role === "admin" ? 1 : 0))
              .slice(0, 2);

            return (
              <div key={sub.id} className="feed-card" style={{ background: "#fff", borderRadius: 16, overflow: "hidden", boxShadow: "0 2px 10px rgba(83,74,183,0.08)" }}>
                {/* 상단 */}
                <div style={{ padding: "14px 16px 12px", cursor: "pointer" }} onClick={() => router.push(`/submissions/${sub.id}`)}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ width: 40, height: 40, borderRadius: "50%", background: "#EEEDFE", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <EmojiAvatar emoji={sub.character_emoji ?? ""} userId={sub.user_id} size={32} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: sub.title ? 15 : 18, fontWeight: 900, color: "#1C1B2E" }}>{sub.username}</span>
                        {sub.week_number && (
                          <span style={{ fontSize: 10, fontWeight: 700, background: "#EEEDFE", color: "#534AB7", borderRadius: 20, padding: "2px 7px" }}>{sub.week_number}주차</span>
                        )}
                        {isMe && (
                          <span style={{ fontSize: 10, fontWeight: 700, background: "var(--md-success-container)", color: "var(--md-success)", borderRadius: 20, padding: "2px 7px" }}>내 콘텐츠</span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: "#6B6990", marginTop: 2 }}>{timeAgo(sub.created_at)}</div>
                    </div>
                    {isNew && <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#E53935", flexShrink: 0 }} />}
                  </div>
                </div>


                {/* embed */}
                <div style={{ position: "relative", overflow: "hidden" }}>
                  <LazyEmbedFrame url={sub.reel_url} />
                  <div
                    style={{ position: "absolute", inset: 0, zIndex: 1, cursor: "pointer" }}
                    onClick={() => window.open(sub.reel_url, "_blank")}
                  />
                </div>

                {/* 피드백 미리보기 */}
                {recentComments.length > 0 && (
                  <div style={{ padding: "10px 16px 8px", borderTop: "0.5px solid #F4F3FF", cursor: "pointer" }} onClick={() => router.push(`/submissions/${sub.id}`)}>
                    {recentComments.map(c => {
                      const tStyle = c.template_type ? TEMPLATE_STYLE[c.template_type] : null;
                      const isAdminComment = c.author_role === "admin";
                      return (
                        <div key={c.id} style={{ display: "flex", gap: 5, marginBottom: 4, alignItems: "center" }}>
                          {tStyle ? (
                            <span style={{ fontSize: 9, fontWeight: 700, flexShrink: 0, padding: "1px 5px", borderRadius: 4, background: tStyle.bg, color: tStyle.color, whiteSpace: "nowrap" }}>
                              {tStyle.label}
                            </span>
                          ) : (
                            <span style={{ fontSize: 11, flexShrink: 0 }}>💬</span>
                          )}
                          {isAdminComment && (
                            <span style={{ fontSize: 9, fontWeight: 700, flexShrink: 0, padding: "1px 5px", borderRadius: 4, background: "#534AB7", color: "#fff", whiteSpace: "nowrap" }}>
                              관리자
                            </span>
                          )}
                          <span style={{ fontSize: 12, fontWeight: 600, color: "#4A4966", flexShrink: 0 }}>
                            {c.author_name ?? "익명"}
                          </span>
                          <span style={{ fontSize: 12, color: "#7B79A0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {stripPrefix(c.content, c.template_type)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 액션 */}
                <div style={{ borderTop: "0.5px solid #F4F3FF", padding: "10px 16px 14px", display: "flex", alignItems: "center", gap: 8 }}>
                  {hasFed ? (
                    <>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "var(--md-success)", display: "flex", alignItems: "center", gap: 4 }}>
                        <i className="ti ti-check" style={{ fontSize: 13 }} /> 피드백 완료
                      </span>
                      <button onClick={() => window.open(sub.reel_url, "_blank")} className="btn-insta" style={{ marginLeft: "auto" }}>
                        인스타 보기
                      </button>
                      <span style={{ fontSize: 11, fontWeight: 700, background: "var(--md-success-container)", color: "var(--md-success)", borderRadius: 20, padding: "3px 8px" }}>+30P 획득</span>
                    </>
                  ) : isMe ? (
                    <>
                      <span style={{ fontSize: 12, color: "#6B6990", background: "#F4F3FF", borderRadius: 8, padding: "5px 12px" }}>내 콘텐츠</span>
                      <button onClick={() => window.open(sub.reel_url, "_blank")} className="btn-insta" style={{ marginLeft: "auto" }}>
                        인스타 보기
                      </button>
                      <span style={{ fontSize: 11, color: "#6B6990" }}>피드백 {sub.comments.length}개</span>
                    </>
                  ) : (
                    <>
                      <button onClick={() => router.push(`/submissions/${sub.id}`)} style={{ padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 700, background: "#534AB7", color: "#fff", border: "none", cursor: "pointer" }}>
                        피드백 달기
                      </button>
                      <button onClick={() => window.open(sub.reel_url, "_blank")} className="btn-insta">
                        인스타 보기
                      </button>
                      <span style={{ marginLeft: "auto", fontSize: 11, color: "#6B6990" }}>피드백 {sub.comments.length}개</span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {hasMoreSubs && (
            <div ref={sentinelRef} style={{ height: 48, display: "flex", alignItems: "center", justifyContent: "center" }}>
              {loadingMore && <div className="spinner" style={{ width: 20, height: 20 }} />}
            </div>
          )}
          </div>

        </main>
      </div>

      {/* ── 토스트 ── */}
      {toast && <div className={`toast${toast.err ? " toast-err" : ""}`}>{toast.msg}</div>}

      {levelUpLevel && (
        <LevelUpModal level={levelUpLevel} onClose={() => setLevelUpLevel(null)} />
      )}

      <CreditModal
        isOpen={creditModalOpen}
        onClose={() => setCreditModalOpen(false)}
        creditCount={creditModalData?.creditCount ?? 0}
        userId={creditModalData?.userId ?? ""}
        mySubmissions={creditModalData?.mySubs ?? []}
        onSuccess={() => {
          setProfile(p => p ? { ...p, credit_count: Math.max(0, (p.credit_count ?? 0) - 1) } : p);
          window.dispatchEvent(new Event("profile-updated"));
          setCreditModalOpen(false);
        }}
        showToast={showToast}
        feedbackCount={feedbackCount}
      />

      <MobileTabBar activePage="feed" username={(profile as any)?.login_id} />
    </div>
  );
}
