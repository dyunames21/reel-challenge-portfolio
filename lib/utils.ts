export { getErrorMessage } from "./errorMessage";

export type ApprovalStatus = "pending" | "approved" | "rejected";

export type Profile = {
  id: string;
  username: string;
  instagram_handle: string;
  total_points: number;
  current_streak: number | null;
  max_streak: number | null;
  role: string | null;
  created_at: string | null;
  approval_status: ApprovalStatus;
  applied_challenge_id: string | null;
};

export function getLevel(points: number): number {
  if (points < 100) return 1;
  if (points < 250) return 2;
  if (points < 500) return 3;
  if (points < 800) return 4;
  if (points < 1200) return 5;
  if (points < 1700) return 6;
  return 7;
}

export function getLevelInfo(points: number): { level: number; current: number; required: number; progress: number } {
  const thresholds = [0, 100, 250, 500, 800, 1200, 1700, 99999];
  const level = getLevel(points);
  const current = points - thresholds[level - 1];
  const required = thresholds[level] - thresholds[level - 1];
  const progress = Math.min((current / required) * 100, 100);
  return { level, current, required, progress };
}

export function isValidReelUrl(url: string): boolean {
  return url.includes("instagram.com/reel/") || url.includes("instagram.com/p/");
}

// Supabase(Postgres timestamp without time zone)는 타임존 표기 없는 문자열을 그대로
// 내려준다 — 실제로는 UTC 값인데, 표기가 없으면 브라우저가 로컬 타임존(KST)으로
// 오인해 파싱하면서 최대 하루까지 날짜가 밀리는 문제가 생긴다. DB에서 가져온
// created_at류 타임스탬프를 Date로 바꿀 땐 항상 이 함수를 거쳐야 한다.
export function parseDbDate(dateStr: string): Date {
  const iso = dateStr.endsWith("Z") || /[+-]\d\d:\d\d$/.test(dateStr) ? dateStr : dateStr.replace(" ", "T") + "Z";
  return new Date(iso);
}

export function timeAgo(dateStr: string): string {
  const diff = Date.now() - parseDbDate(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "방금 전";
  if (mins < 60) return `${mins}분 전`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}시간 전`;
  return `${Math.floor(hours / 24)}일 전`;
}

// 아래 주차 계산은 브라우저/서버(Vercel Node, 기본 UTC) 등 실행 환경의 로컬 타임존과
// 무관하게 항상 KST(UTC+9) 벽시계 기준으로 동작해야 한다. `Date.getDay()`/`getDate()` 같은
// getter는 실행 런타임의 로컬 타임존을 따르므로 서버(UTC)와 브라우저(KST)에서 다른 값을
// 반환할 수 있다 — 그래서 `getUTC*` getter + 명시적 +9h 오프셋 계산만 사용한다.
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

// 실행 시점(epoch)을 KST 벽시계 기준 연/월/일/요일로 변환 (런타임 타임존 영향 없음)
function kstDateParts(epochMs: number): { year: number; month: number; date: number; day: number; hour: number } {
  const shifted = new Date(epochMs + KST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    date: shifted.getUTCDate(),
    day: shifted.getUTCDay(), // 0=일,1=월,2=화,...,6=토
    hour: shifted.getUTCHours(),
  };
}

// "YYYY-MM-DD..." 문자열에서 KST 기준 연/월/일을 뽑아낸다.
// - Z/오프셋이 있는 문자열(예: 관리자 폼에서 new Date(...).toISOString()으로 저장된 값)은
//   절대 시각이므로 +9h 보정 후 날짜를 뽑아야 한다.
// - 오프셋이 없는 문자열(직접 KST 벽시계로 입력/저장된 값)은 앞 10자리를 그대로 쓴다.
function kstDatePartsFromString(dateStr: string): { year: number; month: number; date: number } {
  const hasOffset = dateStr.endsWith("Z") || /[+-]\d\d:\d\d$/.test(dateStr);
  if (hasOffset) {
    const { year, month, date } = kstDateParts(new Date(dateStr).getTime());
    return { year, month, date };
  }
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  return { year: y, month: m - 1, date: d };
}

// KST 기준 연/월/일 00:00을 절대 시각(epoch ms)으로 변환
function kstMidnightMs(year: number, month: number, date: number): number {
  return Date.UTC(year, month, date) - KST_OFFSET_MS;
}

// 한 주: 화요일 00:00(KST) ~ 다음 월요일 23:59(KST)
export function getWeekStart(atMs: number = Date.now()): Date {
  const { year, month, date, day } = kstDateParts(atMs);
  const daysSinceTue = (day + 5) % 7; // 화요일=0, 수=1, ..., 월=6
  return new Date(kstMidnightMs(year, month, date - daysSinceTue));
}

export function getCurrentWeek(startDate: string, atMs: number = Date.now()): number {
  // 해당 시점이 속한 주의 화요일 (화-월 주차 기준, KST)
  const currentWeekTueMs = getWeekStart(atMs).getTime();

  const { year, month, date } = kstDatePartsFromString(startDate);
  const startDayOfWeek = new Date(Date.UTC(year, month, date)).getUTCDay();

  // startDate 이후 첫 번째 화요일 = 1주차 시작
  const daysToTue = (2 - startDayOfWeek + 7) % 7;
  const week1TueMs = kstMidnightMs(year, month, date + daysToTue);

  const diffWeeks = Math.floor((currentWeekTueMs - week1TueMs) / (7 * 24 * 60 * 60 * 1000));
  return Math.max(1, Math.min(4, diffWeeks + 1));
}

export type ConsultingWindow = {
  isOpen: boolean;
  weekNumber: number;
  deadlineDate: Date;         // 그 회차 신청 마감 수요일
  sessionDate: Date;          // 그 회차 줌 세션 금요일
  nextOpenDate: Date;         // 다음 신청 오픈 (금요일 23:00 KST)
  capacityWindowStart: Date;  // 이 회차 신청 집계 시작 시각(금요일 23:00 KST) — 정원 카운트 기준
};

// 계정 상담 신청 주기: 금요일 23:00 ~ 수요일 23:59(KST) 오픈, 목요일 00:00 ~ 금요일 22:59는 닫힘.
// 그 회차의 수요일 23:59 마감 → 이틀 뒤 금요일 22:00 줌 세션.
export function getConsultingWindow(challengeStartDate: string, atMs: number = Date.now()): ConsultingWindow {
  const { year, month, date, day, hour } = kstDateParts(atMs);
  const cycleOffset = (day + 1) % 7; // 토=0, 일=1, 월=2, 화=3, 수=4, 목=5, 금=6

  // 금요일 23시부터는 다음 회차(토요일 버킷)가 이미 열린 것으로 취급 — 오픈 시각을 1시간 앞당김
  const isEarlyFriday = cycleOffset === 6 && hour >= 23;
  const effCycleOffset = isEarlyFriday ? 0 : cycleOffset;
  const effDate = isEarlyFriday ? date + 1 : date;

  const daysToDeadline = 4 - effCycleOffset; // 수요일까지 남은 일수 (목·금 22시까지면 음수 = 마감 지남)
  const isOpen = daysToDeadline >= 0;

  const deadlineMs = kstMidnightMs(year, month, effDate + daysToDeadline);
  const sessionMs = deadlineMs + 2 * 24 * 60 * 60 * 1000;
  // 원래 오픈 시각(토요일 00:00)에서 1시간 당겨서 금요일 23:00으로
  const capacityWindowStartMs = deadlineMs - 4 * 24 * 60 * 60 * 1000 - 60 * 60 * 1000;
  const nextOpenMs = isOpen ? capacityWindowStartMs : capacityWindowStartMs + 7 * 24 * 60 * 60 * 1000;

  // 정오 기준으로 계산해 자정 경계 오차를 피함
  const weekNumber = getCurrentWeek(challengeStartDate, deadlineMs + 12 * 60 * 60 * 1000);

  return {
    isOpen,
    weekNumber,
    deadlineDate: new Date(deadlineMs),
    sessionDate: new Date(sessionMs),
    nextOpenDate: new Date(nextOpenMs),
    capacityWindowStart: new Date(capacityWindowStartMs),
  };
}
