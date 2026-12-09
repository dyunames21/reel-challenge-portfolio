"use client";

import { useState } from "react";
import { supabase } from "@/utils/supabase/client";

export type MySub = {
  id: string;
  title: string | null;
  week_number: number | null;
  reel_url: string;
};

type Props = {
  isOpen: boolean;
  onClose: () => void;
  creditCount: number;
  userId: string;
  mySubmissions: MySub[];
  onSuccess: () => void;
  showToast?: (msg: string, type?: "ok" | "err") => void;
  feedbackCount?: number;
};

export default function CreditModal({ isOpen, onClose, creditCount, userId, mySubmissions, onSuccess, showToast, feedbackCount }: Props) {
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [tamiBlockedSubIds, setTamiBlockedSubIds] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);

  const toast = (msg: string, type?: "ok" | "err") => showToast ? showToast(msg, type) : alert(msg);

  const reset = () => {
    setSelectedSubId(null);
    setSubmitting(false);
    setLoaded(false);
  };

  const handleClose = () => { reset(); onClose(); };

  const handleOpen = async () => {
    if (loaded) return;
    const { data } = await supabase.from("feedback_requests").select("submission_id, status").eq("user_id", userId);
    const blocked = new Set(
      ((data ?? []) as { submission_id: string; status: string }[])
        .filter(r => r.status === "pending" || r.status === "rejected")
        .map(r => r.submission_id)
    );
    setTamiBlockedSubIds(blocked);
    setLoaded(true);
  };

  const handleTami = async () => {
    if (!selectedSubId || submitting) return;
    setSubmitting(true);
    try {
      const { error } = await supabase.rpc("use_credit_for_tami", {
        p_user_id: userId,
        p_submission_id: selectedSubId,
      });
      if (error) throw error;
      try {
        await supabase.from("credit_logs").insert({ user_id: userId, delta: -1, reason: "tami", meta: { submission_id: selectedSubId } });
      } catch { /* ignore */ }
      try {
        const adminId = process.env.NEXT_PUBLIC_ADMIN_USER_ID;
        if (adminId) {
          await supabase.from("notifications").insert({
            user_id: adminId,
            type: "feedback_request",
            submission_id: selectedSubId,
            sender_name: null,
            is_read: false,
          });
        }
      } catch { /* ignore */ }
      toast("타미님에게 피드백을 요청했어요!");
      onSuccess();
      handleClose();
    } catch {
      toast("요청에 실패했어요. 다시 시도해주세요.", "err");
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  // 모달 열릴 때 blocked 목록 로드
  if (!loaded) handleOpen();

  const subLabel = (s: MySub) => s.week_number ? `${s.week_number}주차` : "";
  const subTitle = (s: MySub) => s.title ?? "릴스";
  const remaining = feedbackCount !== undefined ? 5 - (feedbackCount % 5) : null;

  return (
    <div
      style={{
        position: "fixed", top: 0, left: 0,
        width: "100vw", height: "100vh",
        background: "rgba(28,27,46,0.5)",
        zIndex: 9999,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
      onClick={handleClose}
    >
      <div
        style={{
          position: "relative",
          width: "90%", maxWidth: 440,
          maxHeight: "80vh", overflowY: "auto",
          background: "#fff",
          borderRadius: 20,
          padding: "28px 24px",
          zIndex: 10000,
          animation: "fadeIn 0.2s ease both",
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: "var(--md-on-surface)", marginBottom: 4 }}>
            타미 피드백 요청
          </div>
          <div style={{ fontSize: 13, color: "var(--md-outline)" }}>피드백 받을 릴스를 선택해줘요</div>
        </div>

        {/* 보유 현황 */}
        <div style={{
          display: "flex", alignItems: "center", gap: 8,
          background: "rgba(255,200,0,0.12)", border: "0.5px solid rgba(255,200,0,0.35)",
          borderRadius: 10, padding: "10px 14px", marginBottom: 12,
        }}>
          <span style={{ fontSize: 18 }}>🎫</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "var(--md-on-surface)" }}>타미 피드백 티켓 {creditCount}개 보유</div>
            {remaining !== null && creditCount === 0 && (
              <div style={{ fontSize: 11, color: "var(--md-primary)", fontWeight: 600, marginTop: 2 }}>
                피드백 {remaining}개 더 남기면 획득!
              </div>
            )}
          </div>
        </div>

        {creditCount === 0 && (
          <div style={{
            background: "var(--md-surface-1)", border: "0.5px solid var(--md-outline-variant)",
            borderRadius: 10, padding: "12px 14px", marginBottom: 16,
            fontSize: 13, color: "var(--md-outline)", textAlign: "center",
          }}>
            타미 피드백 티켓이 없어요. 피드백 5개를 남기면 1개 획득해요 🎫
          </div>
        )}

        <SubList
          subs={mySubmissions}
          selectedId={selectedSubId}
          onSelect={setSelectedSubId}
          subLabel={subLabel}
          subTitle={subTitle}
          disabledIds={tamiBlockedSubIds}
          disabledLabel="신청중"
        />

        <button
          onClick={handleTami}
          disabled={!selectedSubId || submitting || creditCount === 0}
          style={{
            marginTop: 16, width: "100%",
            background: "var(--md-gradient-primary)", color: "#fff",
            border: "none", borderRadius: 12, padding: "14px", fontSize: 15, fontWeight: 700,
            cursor: (!selectedSubId || submitting || creditCount === 0) ? "not-allowed" : "pointer",
            opacity: (!selectedSubId || submitting || creditCount === 0) ? 0.5 : 1,
          }}
        >
          {submitting ? "요청 중..." : "요청하기 (타미 피드백 티켓 1개 사용)"}
        </button>
      </div>
    </div>
  );
}

function SubList({
  subs, selectedId, onSelect, subLabel, subTitle, disabledIds, disabledLabel,
}: {
  subs: MySub[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  subLabel: (s: MySub) => string;
  subTitle: (s: MySub) => string;
  disabledIds?: Set<string>;
  disabledLabel?: string;
}) {
  if (subs.length === 0) {
    return (
      <div style={{ fontSize: 13, color: "var(--md-outline)", textAlign: "center", padding: "20px 0" }}>
        승인된 릴스가 없어요
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {subs.map(s => {
        const isDisabled = disabledIds?.has(s.id) ?? false;
        const isActive = selectedId === s.id;
        return (
          <div
            key={s.id}
            onClick={() => !isDisabled && onSelect(s.id)}
            style={{
              border: `1.5px solid ${isActive ? "var(--md-primary)" : "var(--md-outline-variant)"}`,
              borderRadius: 12, padding: "12px 14px",
              background: isDisabled ? "var(--md-surface-2)" : isActive ? "var(--md-primary-container)" : "var(--md-surface)",
              cursor: isDisabled ? "not-allowed" : "pointer",
              opacity: isDisabled ? 0.6 : 1,
              transition: "all 0.15s",
              display: "flex", alignItems: "center", gap: 10,
            }}
          >
            <div style={{
              width: 20, height: 20, borderRadius: "50%", flexShrink: 0,
              border: `2px solid ${isActive ? "var(--md-primary)" : "var(--md-outline-variant)"}`,
              background: isActive ? "var(--md-primary)" : "transparent",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              {isActive && <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#fff" }} />}
            </div>
            {subLabel(s) && (
              <span style={{
                fontSize: 11, fontWeight: 700, flexShrink: 0,
                background: isActive ? "var(--md-primary)" : "var(--md-surface-2)",
                color: isActive ? "#fff" : "var(--md-on-surface-variant)",
                borderRadius: 20, padding: "2px 8px",
              }}>
                {subLabel(s)}
              </span>
            )}
            <span style={{
              fontSize: 13, fontWeight: 600,
              color: isActive ? "var(--md-primary)" : "var(--md-on-surface)",
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1,
            }}>
              {subTitle(s)}
            </span>
            {isDisabled && (
              <span style={{ fontSize: 10, fontWeight: 700, color: "#534AB7", background: "#F0EEFF", borderRadius: 20, padding: "2px 8px", flexShrink: 0 }}>
                {disabledLabel ?? "신청중"}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
