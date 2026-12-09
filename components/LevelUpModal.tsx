"use client";

import { useEffect } from "react";

const LEVEL_META: Record<number, { name: string; emoji: string; color: string }> = {
  2: { name: "성장",   emoji: "🌿", color: "#1D9E75" },
  3: { name: "개화",   emoji: "🌸", color: "#D4537E" },
  4: { name: "열매",   emoji: "🍎", color: "#C62828" },
  5: { name: "빛남",   emoji: "✨", color: "#BA7517" },
  6: { name: "전설",   emoji: "🔥", color: "#E65100" },
  7: { name: "마스터", emoji: "👑", color: "#534AB7" },
};

type Props = { level: number; onClose: () => void };

export default function LevelUpModal({ level, onClose }: Props) {
  const meta = LEVEL_META[level] ?? { name: "성장", emoji: "🎉", color: "#534AB7" };

  useEffect(() => {
    const t = setTimeout(onClose, 4000);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 99999,
        background: "rgba(28,27,46,0.6)",
        display: "flex", alignItems: "center", justifyContent: "center",
        animation: "fadeIn 0.2s ease",
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: "#fff", borderRadius: 24, padding: "36px 32px",
          textAlign: "center", maxWidth: 320, width: "90%",
          boxShadow: "0 24px 60px rgba(83,74,183,0.25)",
          animation: "slideUp 0.35s cubic-bezier(0.22,1,0.36,1)",
        }}
      >
        <div style={{ fontSize: 64, marginBottom: 12, lineHeight: 1 }}>{meta.emoji}</div>
        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--md-outline)", letterSpacing: "0.08em", marginBottom: 6 }}>
          LEVEL UP!
        </div>
        <div style={{
          fontSize: 40, fontWeight: 900, color: meta.color,
          marginBottom: 4, letterSpacing: "-0.03em",
        }}>
          Lv.{level}
        </div>
        <div style={{ fontSize: 18, fontWeight: 800, color: "var(--md-on-surface)", marginBottom: 20 }}>
          {meta.name}
        </div>
        <div style={{ fontSize: 13, color: "var(--md-outline)", marginBottom: 24 }}>
          새로운 레벨에 도달했어요 🎊
        </div>
        <button
          onClick={onClose}
          style={{
            width: "100%", padding: "12px", borderRadius: 12,
            background: "var(--md-gradient-primary)", color: "#fff",
            border: "none", fontSize: 14, fontWeight: 700, cursor: "pointer",
          }}
        >
          확인
        </button>
      </div>
    </div>
  );
}
