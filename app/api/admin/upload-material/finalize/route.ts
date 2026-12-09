import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { NextRequest, NextResponse } from "next/server";

// 브라우저가 Storage에 직접 업로드를 마친 뒤, 이 라우트로 (작은 JSON만) 호출해 DB 레코드를 생성한다.
export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { challengeId, title, description, fileUrl } = await req.json();
    if (!challengeId || !title || !fileUrl) {
      return NextResponse.json({ error: "필수 항목 누락" }, { status: 400 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return NextResponse.json({ error: "서버 환경변수 누락" }, { status: 500 });

    const adminClient = createClient(url, key);

    const { data: mat, error: dbErr } = await adminClient.from("materials").insert({
      challenge_id: challengeId,
      title: String(title).trim(),
      description: description ? String(description).trim() || null : null,
      file_url: fileUrl,
    }).select("id, title, description, file_url, created_at").single();

    if (dbErr) return NextResponse.json({ error: `DB: ${dbErr.message}` }, { status: 500 });

    return NextResponse.json({ material: mat });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
