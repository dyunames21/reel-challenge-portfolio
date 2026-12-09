"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import MobileTabBar from "@/components/MobileTabBar";
import EmojiAvatar from "@/components/EmojiAvatar";
import { supabase } from "@/utils/supabase/client";
import { timeAgo } from "@/lib/utils";

type Post = {
  id: string;
  user_id: string;
  instagram_id: string | null;
  q1: string;
  q2: string;
  q3: string;
  q4: string;
  answer: string | null;
  answered_at: string | null;
  is_private: boolean;
  created_at: string;
  profiles: { username: string; character_emoji: string | null; login_id: string } | null;
};

const QUESTIONS = [
  "인스타그램 아이디",
  "인스타그램을 운영한 기간을 알려주세요.",
  "인스타그램을 운영하는 목적은 무엇인가요? (ex. 수익화, 자아표출, 브랜딩, 제품 판매 등)",
  "현재 인스타그램 운영 중 가장 고민이 되는 부분은 무엇인가요?",
  "앞으로 1년 후 내 계정의 모습을 그려봤을 때, 이 계정처럼 되고 싶다 하는 계정이 있나요?",
];

export default function ConsultingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [post, setPost] = useState<Post | null>(null);
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const [myRole, setMyRole] = useState<string | null>(null);
  const [myLoginId, setMyLoginId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [likeCount, setLikeCount] = useState(0);
  const [isLiked, setIsLiked] = useState(false);
  const [answerText, setAnswerText] = useState("");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => {
    if (!id) return;
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }

      const [{ data: me }, { data: p }, { data: likes }] = await Promise.all([
        supabase.from("profiles").select("role, login_id").eq("id", user.id).single(),
        supabase.from("consulting_posts")
          .select("id, user_id, instagram_id, q1, q2, q3, q4, answer, answered_at, is_private, created_at, profiles!consulting_posts_user_id_fkey(username, character_emoji, login_id)")
          .eq("id", id).single(),
        supabase.from("consulting_likes").select("user_id").eq("post_id", id),
      ]);

      setMyUserId(user.id);
      setMyRole((me as { role: string | null } | null)?.role ?? null);
      setMyLoginId((me as { login_id: string } | null)?.login_id ?? null);

      if (!p) { router.replace("/consulting"); return; }
      const loaded = p as unknown as Post;
      setPost(loaded);
      if (loaded.answer) setAnswerText(loaded.answer);

      const likeArr = (likes ?? []) as { user_id: string }[];
      setLikeCount(likeArr.length);
      setIsLiked(likeArr.some(l => l.user_id === user.id));
      setLoading(false);
    };
    load();
  }, [id, router]);

  const handleLike = async () => {
    if (!myUserId) return;
    setIsLiked(prev => !prev);
    setLikeCount(prev => Math.max(0, prev + (isLiked ? -1 : 1)));
    if (isLiked) {
      await supabase.from("consulting_likes").delete().eq("post_id", id).eq("user_id", myUserId);
    } else {
      await supabase.from("consulting_likes").insert({ post_id: id, user_id: myUserId });
    }
  };

  const handleSaveAnswer = async () => {
    if (!answerText.trim() || saving) return;
    setSaving(true);
    const { error } = await supabase.from("consulting_posts")
      .update({ answer: answerText.trim(), answered_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      showToast("저장에 실패했습니다.");
    } else {
      setPost(prev => prev ? { ...prev, answer: answerText.trim(), answered_at: new Date().toISOString() } : prev);
      showToast("답변이 저장됐어요 ✅");
    }
    setSaving(false);
  };

  const isAdmin = myRole === "admin";
  const isAuthor = myUserId === post?.user_id;
  const canSeeContent = isAdmin || isAuthor || !post?.is_private;

  if (loading) return (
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

  if (!post) return null;

  return (
    <div className="app-layout">
      <div className="app-body">
      <Sidebar activePage="consulting" />

      <div className="main-content">
        {/* 뒤로가기 */}
        <button
          onClick={() => router.push("/consulting")}
          style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", color: "var(--md-outline)", fontSize: 13, fontWeight: 600, padding: 0, marginBottom: 14, fontFamily: "inherit" }}
        >
          <i className="ti ti-arrow-left" style={{ fontSize: 16 }} /> 상담소 목록
        </button>

        <div className="card" style={{ padding: "18px 18px 20px" }}>
          {/* 작성자 정보 */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
            <div style={{ width: 40, height: 40, borderRadius: "50%", overflow: "hidden", flexShrink: 0, background: "var(--md-surface-2)" }}>
              <EmojiAvatar emoji={post.profiles?.character_emoji ?? ""} userId={post.user_id} size={40} />
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{post.profiles?.username ?? "알 수 없음"}</div>
              <div style={{ fontSize: 11, color: "var(--md-outline)" }}>{timeAgo(post.created_at)}</div>
            </div>
            <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6 }}>
              {post.is_private && (
                <span style={{ fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 20, background: "#F3F4F6", color: "#6B7280", display: "flex", alignItems: "center", gap: 3 }}>
                  <i className="ti ti-lock" style={{ fontSize: 10 }} /> 비공개
                </span>
              )}
              <span style={{
                fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 20,
                background: post.answer ? "#E8F5E9" : "#FFF8E1",
                color: post.answer ? "#2E7D32" : "#E65100",
              }}>
                {post.answer ? "✅ 답변완료" : "🕐 답변 대기중"}
              </span>
            </div>
          </div>

          {/* 질문 내용 또는 비공개 메시지 */}
          {canSeeContent ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {QUESTIONS.map((q, i) => {
                const answer = [post.instagram_id, post.q1, post.q2, post.q3, post.q4][i];
                return (
                  <div key={i}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--md-primary)", marginBottom: 4 }}>
                      Q{i + 1}. {q}
                    </div>
                    <div style={{ fontSize: 13, color: "var(--md-on-surface)", lineHeight: 1.7, whiteSpace: "pre-wrap", background: "var(--md-surface-1)", borderRadius: 10, padding: "10px 12px" }}>
                      {answer}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: "32px 0", color: "var(--md-outline)" }}>
              <i className="ti ti-lock" style={{ fontSize: 36, display: "block", marginBottom: 10 }} />
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--md-on-surface)", marginBottom: 6 }}>비공개 상담입니다</div>
              <div style={{ fontSize: 12 }}>작성자와 타미님만 내용을 볼 수 있어요.</div>
            </div>
          )}

          {/* 나도 궁금해요 */}
          {!post.is_private && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--md-outline-variant)" }}>
              <button
                onClick={handleLike}
                style={{
                  display: "flex", alignItems: "center", gap: 5, padding: "7px 14px", borderRadius: 20,
                  background: isLiked ? "#FFF0F2" : "var(--md-surface-1)",
                  border: `1.5px solid ${isLiked ? "#ED4956" : "var(--md-outline-variant)"}`,
                  color: isLiked ? "#ED4956" : "var(--md-outline)",
                  fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                  transition: "all 0.15s ease",
                }}
              >
                <i className="ti ti-heart" style={{ fontSize: 14, WebkitTextStroke: isLiked ? "0.5px #ED4956" : "none" as string }} />
                나도 궁금해요 {likeCount > 0 && `(${likeCount})`}
              </button>
            </div>
          )}
        </div>

        {/* 답변 섹션 - 비공개면 작성자/어드민만 */}
        {canSeeContent && (
          <div className="card" style={{ padding: "18px 18px 20px", marginTop: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
              <div style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--md-primary)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <span style={{ fontSize: 14 }}>💜</span>
              </div>
              <div style={{ fontSize: 14, fontWeight: 800, color: "var(--md-primary)" }}>타미님의 답변</div>
            </div>

            {post.answer ? (
              <>
                <div style={{
                  fontSize: 13, color: "var(--md-on-surface)", lineHeight: 1.75,
                  whiteSpace: "pre-wrap", background: "#F4F3FF",
                  borderRadius: 12, padding: "14px 16px",
                  borderLeft: "3px solid var(--md-primary)",
                }}>
                  {post.answer}
                </div>
                {post.answered_at && (
                  <div style={{ fontSize: 11, color: "var(--md-outline)", marginTop: 8, textAlign: "right" }}>
                    {timeAgo(post.answered_at)} 답변
                  </div>
                )}
                {/* 어드민: 답변 수정 */}
                {isAdmin && (
                  <div style={{ marginTop: 16 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "var(--md-outline)", marginBottom: 6 }}>답변 수정</div>
                    <textarea
                      className="form-input"
                      rows={5}
                      style={{ resize: "vertical", lineHeight: 1.65 }}
                      value={answerText}
                      onChange={e => setAnswerText(e.target.value)}
                    />
                    <button
                      onClick={handleSaveAnswer}
                      disabled={saving || !answerText.trim()}
                      style={{ marginTop: 8, padding: "9px 20px", borderRadius: 10, background: "var(--md-primary)", color: "#fff", fontSize: 13, fontWeight: 700, border: "none", cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.5 : 1 }}
                    >
                      {saving ? "저장 중..." : "수정 저장"}
                    </button>
                  </div>
                )}
              </>
            ) : isAdmin ? (
              <>
                <textarea
                  className="form-input"
                  rows={6}
                  style={{ resize: "vertical", lineHeight: 1.65 }}
                  value={answerText}
                  onChange={e => setAnswerText(e.target.value)}
                  placeholder="답변을 작성해주세요"
                />
                <button
                  onClick={handleSaveAnswer}
                  disabled={saving || !answerText.trim()}
                  style={{ marginTop: 10, width: "100%", padding: "12px", borderRadius: 12, background: "var(--md-primary)", color: "#fff", fontSize: 14, fontWeight: 700, border: "none", cursor: (saving || !answerText.trim()) ? "not-allowed" : "pointer", opacity: (saving || !answerText.trim()) ? 0.5 : 1 }}
                >
                  {saving ? "저장 중..." : "답변 등록"}
                </button>
              </>
            ) : (
              <div style={{ textAlign: "center", padding: "20px 0", color: "var(--md-outline)", fontSize: 13 }}>
                <div style={{ fontSize: 24, marginBottom: 8 }}>⏳</div>
                곧 답변드릴게요. 조금만 기다려주세요!
              </div>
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

      <MobileTabBar handle={myLoginId ?? undefined} />
    </div>
  );
}
