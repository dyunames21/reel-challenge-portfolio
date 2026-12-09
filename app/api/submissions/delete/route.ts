import { NextRequest, NextResponse } from "next/server";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { addPoints } from "@/lib/points";

const adminClient = createAdminClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: NextRequest) {
  const { submission_id } = await req.json();
  if (!submission_id) return NextResponse.json({ error: "submission_id가 필요합니다." }, { status: 400 });

  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  const isAdmin = (profile as { role?: string } | null)?.role === "admin";

  const { data: sub } = await adminClient
    .from("submissions")
    .select("id, user_id, status, points_earned")
    .eq("id", submission_id)
    .single();
  if (!sub) return NextResponse.json({ error: "제출물을 찾을 수 없습니다." }, { status: 404 });

  if (sub.user_id !== user.id && !isAdmin) {
    return NextResponse.json({ error: "본인 제출물만 삭제할 수 있어요." }, { status: 403 });
  }

  const { error: delErr } = await adminClient.from("submissions").delete().eq("id", submission_id);
  if (delErr) return NextResponse.json({ error: "삭제에 실패했어요." }, { status: 500 });

  // 메인 릴스는 제출 즉시 자동 승인되어 포인트가 지급되므로, 삭제 시 지급됐던 포인트를 회수한다
  if (sub.status === "approved" && (sub.points_earned ?? 0) > 0) {
    await addPoints(adminClient, sub.user_id, -(sub.points_earned ?? 0));
  }

  return NextResponse.json({ ok: true });
}
