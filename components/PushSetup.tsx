"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

const DISMISS_KEY = "push_onboard_dismissed_at";
const DISMISS_DAYS = 7;
const INAPP_DISMISS_KEY = "inapp_browser_dismissed_at";
const INAPP_DISMISS_DAYS = 1;

function dismissedWithin(key: string, days: number): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    return Date.now() - Number(raw) < days * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function markDismissed(key: string) {
  try {
    localStorage.setItem(key, Date.now().toString());
  } catch { /* ignore */ }
}

function detectInAppBrowser(ua: string): string | null {
  if (/KAKAOTALK/i.test(ua)) return "카카오톡";
  if (/Instagram/i.test(ua)) return "인스타그램";
  if (/FBAN|FBAV/i.test(ua)) return "페이스북";
  if (/Line\//i.test(ua)) return "라인";
  return null;
}

// "데스크톱 웹 사이트로 보기"가 켜져 있으면 iPhone/iPad도 UA가 Macintosh로 찍힌다.
// 이 경우 UA만으로는 iOS 여부를 판별할 수 없어서, 터치 지원 여부를 함께 확인한다
// (실제 Mac은 터치스크린이 없어 maxTouchPoints가 0이다).
function isIOSDevice(ua: string): boolean {
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  const isMacUA = /Macintosh/.test(ua);
  const maxTouchPoints = typeof navigator !== "undefined" ? navigator.maxTouchPoints : 0;
  return isMacUA && maxTouchPoints > 1;
}

function isMobileDevice(ua: string): boolean {
  const uaMobile = /iPhone|iPad|iPod|Android/i.test(ua);
  let viewportMobile = false;
  try {
    viewportMobile = window.matchMedia("(max-width: 768px)").matches;
  } catch { /* ignore */ }
  return uaMobile || viewportMobile || isIOSDevice(ua);
}

type Screen = "none" | "inapp" | "ios-intro" | "ios-tutorial" | "allow";

export default function PushSetup() {
  const [screen, setScreen] = useState<Screen>("none");

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      try {
        const ua = navigator.userAgent;
        if (!isMobileDevice(ua)) return; // 데스크톱은 온보딩 자체를 띄우지 않음

        const inAppName = detectInAppBrowser(ua);
        if (inAppName && !dismissedWithin(INAPP_DISMISS_KEY, INAPP_DISMISS_DAYS)) {
          setScreen("inapp");
          return; // 인앱 브라우저에서는 알림 설정을 진행하지 않음
        }

        const isIOS = isIOSDevice(ua);
        const isStandalone =
          (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
          window.matchMedia("(display-mode: standalone)").matches;

        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (cancelled || !user) return;

        // iOS를 홈 화면에 아직 추가하지 않은 상태에서는 PushManager 등 알림 API 자체가
        // 브라우저에 노출되지 않을 수 있다. 그래서 이 지원 여부 체크보다 먼저,
        // "설치 유도" 화면을 띄울지부터 판단해야 한다 (여기서 API 지원 체크로 막아버리면
        // 정작 설치를 유도해야 할 사람에게 아무것도 안 뜨는 문제가 생김).
        if (isIOS && !isStandalone) {
          if (dismissedWithin(DISMISS_KEY, DISMISS_DAYS)) return;
          setScreen("ios-intro");
          return;
        }

        // 여기부터는 실제로 구독을 시도하므로 API 지원이 필요하다
        if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;

        if (Notification.permission === "granted") {
          registerPush().catch(() => {});
          return;
        }
        if (Notification.permission !== "default") return;
        if (dismissedWithin(DISMISS_KEY, DISMISS_DAYS)) return;

        setScreen("allow");
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error("[PushSetup] onboarding check failed", err);
      }
    };

    run();
    return () => { cancelled = true; };
  }, []);

  const handleAllow = async () => {
    setScreen("none");
    const permission = await Notification.requestPermission();
    if (permission === "granted") registerPush();
  };

  const handleDismiss = () => {
    setScreen("none");
    markDismissed(DISMISS_KEY);
  };

  const handleDismissInApp = () => {
    setScreen("none");
    markDismissed(INAPP_DISMISS_KEY);
  };

  if (screen === "none") return null;

  if (screen === "inapp") {
    return (
      <div style={{
        position: "fixed", top: 0, left: 0, right: 0, zIndex: 9998,
        background: "#1a1a2e", color: "#fff", fontSize: 12.5, lineHeight: 1.5,
        display: "flex", alignItems: "center", gap: 10,
        padding: "10px 14px calc(10px + env(safe-area-inset-top))",
      }}>
        <span style={{ fontSize: 16, flexShrink: 0 }}>⚠️</span>
        <span style={{ flex: 1 }}>
          지금 브라우저(인앱)에서는 알림을 받을 수 없어요.<br />
          <b>⋯ 더보기</b> 또는 <b>공유하기</b> 버튼에서 <b>다른 브라우저로 열기</b>를 눌러주세요.
        </span>
        <button
          onClick={handleDismissInApp}
          style={{ background: "none", border: "none", color: "#9C9AB0", fontSize: 18, cursor: "pointer", flexShrink: 0, padding: 4 }}
        >
          ×
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 9999,
        background: "#fff",
        display: "flex", flexDirection: "column",
        animation: "push-onboard-in 0.25s ease",
      }}
    >
      <style>{`
        @keyframes push-onboard-in { from { opacity: 0; } to { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          [data-push-onboard] { animation: none !important; }
        }
      `}</style>

      {screen === "ios-intro" && (
        <div data-push-onboard style={{ display: "flex", flexDirection: "column", height: "100%" }}>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 32px", textAlign: "center" }}>
            <div style={{
              width: 84, height: 84, borderRadius: "50%", background: "#6C63FF",
              display: "flex", alignItems: "center", justifyContent: "center",
              marginBottom: 28, boxShadow: "0 8px 24px rgba(108,99,255,0.28)",
            }}>
              <span style={{ fontSize: 38 }}>🔔</span>
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#1a1a2e", marginBottom: 12 }}>
              푸시 알림 받기
            </div>
            <div style={{ fontSize: 14, color: "#767489", lineHeight: 1.7 }}>
              피드백, 리마인더, 공지 알림을<br />가장 먼저 받아보세요! 🚀<br /><br />
              <b style={{ color: "#1a1a2e" }}>iOS는 홈 화면에 추가해야</b><br />알림을 받을 수 있어요
            </div>
          </div>
          <div style={{ padding: "0 20px calc(24px + env(safe-area-inset-bottom))" }}>
            <button
              onClick={() => setScreen("ios-tutorial")}
              style={{
                width: "100%", background: "#1a1a2e", color: "#fff", border: "none",
                borderRadius: 14, padding: "16px", fontSize: 15, fontWeight: 700,
                cursor: "pointer", marginBottom: 14,
              }}
            >
              홈 화면에 추가하는 방법 보기
            </button>
            <button
              onClick={handleDismiss}
              style={{
                display: "block", width: "100%", background: "none", border: "none",
                color: "#9C9AB0", fontSize: 13, textDecoration: "underline",
                cursor: "pointer", padding: "2px 0",
              }}
            >
              나중에 받을게요
            </button>
          </div>
        </div>
      )}

      {screen === "ios-tutorial" && (
        <div data-push-onboard style={{ display: "flex", flexDirection: "column", height: "100%", padding: "14px 18px calc(20px + env(safe-area-inset-bottom))", overflowY: "auto" }}>
          <button
            onClick={() => setScreen("ios-intro")}
            style={{ alignSelf: "flex-start", background: "none", border: "none", fontSize: 20, color: "#1a1a2e", cursor: "pointer", padding: "6px 4px 14px" }}
          >
            ←
          </button>
          <div style={{ fontSize: 18, fontWeight: 800, color: "#1a1a2e", marginBottom: 18, lineHeight: 1.4 }}>
            홈 화면에 추가하고<br />알림을 받아보세요!
          </div>

          <TutorialStep num={1} label={<><b>공유 아이콘</b>을 찾아 탭</>}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, background: "#F2F2F7", borderRadius: 14, padding: "16px 12px" }}>
              <div style={{
                width: 52, height: 52, borderRadius: 14, background: "#fff", border: "2px solid #6C63FF",
                display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, color: "#6C63FF",
                boxShadow: "0 2px 6px rgba(0,0,0,0.08)",
              }}>
                ⬆
              </div>
              <div style={{ fontSize: 11.5, color: "#6B6990", textAlign: "center", lineHeight: 1.6 }}>
                네모 안에 위쪽 화살표 모양이에요<br />
                상단이나 하단 툴바에 있고,<br />
                <b style={{ color: "#6C63FF" }}>하단에 없다면 "•••" 더보기 버튼 안에 있어요</b>
              </div>
            </div>
          </TutorialStep>

          <TutorialStep num={2} label={<>목록에서 <b>홈 화면에 추가</b> 탭</>}>
            <SheetList>
              <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", borderRadius: 10, padding: "8px 10px", marginBottom: 6, boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}>
                <div style={{ width: 30, height: 30, borderRadius: 7, background: "linear-gradient(160deg,#a893f4 0%,#7d6aea 100%)", flexShrink: 0 }} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: "#1a1a2e" }}>꼬박꼬박 작업실</div>
                  <div style={{ fontSize: 10, color: "#8E8E93", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>reel-challenge-ctmq.vercel.app</div>
                </div>
              </div>
              <SheetItem icon="☆">즐겨찾기에 추가</SheetItem>
              <SheetItem icon="▤">빠른 메모에 추가</SheetItem>
              <SheetItem icon="🔍">페이지에서 찾기</SheetItem>
              <SheetItem icon="＋" highlight>홈 화면에 추가</SheetItem>
            </SheetList>
          </TutorialStep>

          <TutorialStep num={3} label="추가된 앱 아이콘 실행" last>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", background: "#fff", borderRadius: 14, padding: 16 }}>
              <div style={{
                width: 64, height: 64, borderRadius: 16,
                background: "linear-gradient(160deg,#a893f4 0%,#7d6aea 100%)",
                position: "relative", boxShadow: "0 8px 16px -6px rgba(97,79,214,0.55)",
                display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden",
              }}>
                <span style={{ fontWeight: 800, fontSize: 20, color: "#fff", letterSpacing: -0.5, textShadow: "0 2px 0 rgba(64,48,150,0.45)" }}>꼬박</span>
              </div>
              <div style={{ fontSize: 18, color: "#6C63FF", marginTop: 6 }}>↑</div>
              <div style={{ fontSize: 12, color: "#6C63FF", fontWeight: 700 }}>here!</div>
            </div>
          </TutorialStep>

          <div style={{ marginTop: 4, background: "#F4F3FF", borderRadius: 12, padding: "12px 14px", fontSize: 12, color: "#534AB7", lineHeight: 1.6, textAlign: "center" }}>
            앱을 실행하면 알림 허용 화면이<br />바로 떠요 🔔
          </div>

          <button
            onClick={handleDismiss}
            style={{
              display: "block", width: "100%", background: "none", border: "none",
              color: "#9C9AB0", fontSize: 12, textDecoration: "underline",
              cursor: "pointer", padding: "16px 0 2px",
            }}
          >
            나중에 받을게요
          </button>
        </div>
      )}

      {screen === "allow" && (
        <div data-push-onboard style={{ display: "flex", flexDirection: "column", height: "100%" }}>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 32px", textAlign: "center" }}>
            <div style={{
              width: 84, height: 84, borderRadius: "50%", background: "#6C63FF",
              display: "flex", alignItems: "center", justifyContent: "center",
              marginBottom: 28, boxShadow: "0 8px 24px rgba(108,99,255,0.28)",
            }}>
              <span style={{ fontSize: 38 }}>🔔</span>
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#1a1a2e", marginBottom: 12 }}>
              푸시 알림 받기
            </div>
            <div style={{ fontSize: 14, color: "#767489", lineHeight: 1.6 }}>
              피드백, 리마인더, 공지 알림을<br />가장 먼저 받아보세요! 🚀
            </div>
          </div>
          <div style={{ padding: "0 20px calc(24px + env(safe-area-inset-bottom))" }}>
            <button
              onClick={handleAllow}
              style={{
                width: "100%", background: "#1a1a2e", color: "#fff", border: "none",
                borderRadius: 14, padding: "16px", fontSize: 15, fontWeight: 700,
                cursor: "pointer", marginBottom: 14,
              }}
            >
              알림 받기
            </button>
            <button
              onClick={handleDismiss}
              style={{
                display: "block", width: "100%", background: "none", border: "none",
                color: "#9C9AB0", fontSize: 13, textDecoration: "underline",
                cursor: "pointer", padding: "2px 0",
              }}
            >
              나중에 받을게요
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function TutorialStep({ num, label, children, last }: { num: number; label: React.ReactNode; children: React.ReactNode; last?: boolean }) {
  return (
    <div style={{ marginBottom: last ? 14 : 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: "#1a1a2e", marginBottom: 8 }}>
        <span style={{
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          width: 18, height: 18, borderRadius: "50%", background: "#6C63FF",
          color: "#fff", fontSize: 10, fontWeight: 800, flexShrink: 0,
        }}>
          {num}
        </span>
        {label}
      </div>
      {children}
    </div>
  );
}

function SheetList({ children }: { children: React.ReactNode }) {
  return <div style={{ background: "#F2F2F7", borderRadius: 12, padding: 6, display: "flex", flexDirection: "column", gap: 2 }}>{children}</div>;
}

function SheetItem({ icon, highlight, children }: { icon: string; highlight?: boolean; children: React.ReactNode }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 10, padding: "9px 10px", fontSize: 12.5, borderRadius: 8,
      color: highlight ? "#6C63FF" : "#1a1a2e",
      fontWeight: highlight ? 700 : 400,
      background: highlight ? "#fff" : "transparent",
      boxShadow: highlight ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
    }}>
      <span style={{ width: 20, textAlign: "center", color: highlight ? "#6C63FF" : "#8E8E93" }}>{icon}</span>
      {children}
    </div>
  );
}

async function registerPush() {
  const reg = await navigator.serviceWorker.register("/sw.js");
  const existing = await reg.pushManager.getSubscription();
  const sub = existing ?? await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!),
  });
  const { endpoint, keys } = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from("push_subscriptions").upsert(
    { user_id: user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth },
    { onConflict: "user_id,endpoint" }
  );
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}
