import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendPushToUser } from "@/lib/push";
import { getCurrentWeek } from "@/lib/utils";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

type Member = { id: string; username: string };

async function getActiveChallengeAndMembers() {
  const { data: challenge } = await supabase
    .from("challenges")
    .select("id, start_date")
    .eq("is_active", true)
    .maybeSingle();
  if (!challenge) return null;

  const { data: members } = await supabase
    .from("profiles")
    .select("id, username")
    .eq("role", "member")
    .eq("approval_status", "approved")
    .eq("applied_challenge_id", challenge.id);

  return { challenge: challenge as { id: string; start_date: string }, members: (members as Member[]) ?? [] };
}

async function notifyMany(members: Member[], type: string, title: string, body: string, url?: string) {
  await Promise.allSettled(members.map(async (m) => {
    await supabase.from("notifications").insert({
      user_id: m.id,
      type,
      sender_name: "타미",
      is_read: false,
    });
    await sendPushToUser(m.id, { title, body, url });
  }));
}

async function runDailyFeedback() {
  const ctx = await getActiveChallengeAndMembers();
  if (!ctx) return { sent: 0 };
  await notifyMany(ctx.members, "daily_feedback", "오늘의 피드백 타임 📣", "멤버들에게 피드백을 남겨보세요!", "/feed");
  return { sent: ctx.members.length };
}

async function runLectureReminder() {
  const ctx = await getActiveChallengeAndMembers();
  if (!ctx) return { sent: 0 };
  await notifyMany(ctx.members, "lecture_reminder", "곧 강의가 시작해요 📚", "강의 10분전입니다", "/lectures");
  return { sent: ctx.members.length };
}

async function runUploadReminder() {
  const ctx = await getActiveChallengeAndMembers();
  if (!ctx) return { sent: 0 };
  const { challenge, members } = ctx;
  const currentWeek = getCurrentWeek(challenge.start_date);

  const { data: subs } = await supabase
    .from("submissions")
    .select("user_id")
    .eq("challenge_id", challenge.id)
    .is("mission_id", null)
    .neq("status", "rejected")
    .eq("week_number", currentWeek);

  const countMap: Record<string, number> = {};
  ((subs ?? []) as { user_id: string }[]).forEach((s) => {
    countMap[s.user_id] = (countMap[s.user_id] ?? 0) + 1;
  });

  const results = await Promise.allSettled(members.map(async (m) => {
    const count = countMap[m.id] ?? 0;
    if (count >= 2) return false;
    const type = count === 0 ? "upload_reminder_2left" : "upload_reminder_1left";
    const body = count === 0
      ? "주 2회 업로드가 남았습니다, 콘텐츠를 업로드해보세요!"
      : "주 1회 업로드가 남았습니다, 콘텐츠를 업로드해보세요!";
    await supabase.from("notifications").insert({
      user_id: m.id,
      type,
      sender_name: "타미",
      is_read: false,
    });
    await sendPushToUser(m.id, { title: "업로드를 잊지 마세요! ⏰", body, url: "/mission" });
    return true;
  }));
  const sent = results.filter(r => r.status === "fulfilled" && r.value).length;
  return { sent };
}

async function runSubmissionReminder() {
  const ctx = await getActiveChallengeAndMembers();
  if (!ctx) return { sent: 0 };
  const { challenge, members } = ctx;
  const currentWeek = getCurrentWeek(challenge.start_date);

  const { data: subMissions } = await supabase
    .from("missions")
    .select("id")
    .eq("challenge_id", challenge.id)
    .eq("mission_type", "sub")
    .eq("week_number", currentWeek)
    .eq("is_active", true);

  const missionIds = ((subMissions ?? []) as { id: string }[]).map((m) => m.id);
  if (missionIds.length === 0) return { sent: 0 };

  const { data: subs } = await supabase
    .from("submissions")
    .select("user_id")
    .in("mission_id", missionIds)
    .neq("status", "rejected");

  const doneSet = new Set(((subs ?? []) as { user_id: string }[]).map((s) => s.user_id));
  const targets = members.filter(m => !doneSet.has(m.id));

  await notifyMany(targets, "submission_reminder", "서브미션을 잊지 마세요! 📌", "이번 주 서브미션을 아직 제출하지 않았어요, 잊지 말고 인증해주세요!", "/mission");
  return { sent: targets.length };
}

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const job = req.nextUrl.searchParams.get("job");
  try {
    switch (job) {
      case "daily-feedback": return NextResponse.json(await runDailyFeedback());
      case "upload-reminder": return NextResponse.json(await runUploadReminder());
      case "submission-reminder": return NextResponse.json(await runSubmissionReminder());
      case "lecture-reminder": return NextResponse.json(await runLectureReminder());
      default: return NextResponse.json({ error: "unknown job" }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
