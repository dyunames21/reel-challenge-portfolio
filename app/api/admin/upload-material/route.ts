import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { NextRequest, NextResponse } from "next/server";

// 파일 바이트는 이 함수를 거치지 않고 브라우저에서 Supabase Storage로 직접 업로드된다
// (Vercel 함수의 요청 본문 크기 제한 때문에 큰 PPT 등에서 413이 나던 문제 회피).
// 이 라우트는 업로드용 signed URL만 발급한다.
export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { challengeId, filename } = await req.json();
    if (!challengeId || !filename) {
      return NextResponse.json({ error: "필수 항목 누락" }, { status: 400 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return NextResponse.json({ error: "서버 환경변수 누락" }, { status: 500 });

    const adminClient = createClient(url, key);

    const ext = String(filename).split(".").pop() ?? "bin";
    const path = `${challengeId}/${Date.now()}.${ext}`;

    const { data, error } = await adminClient.storage.from("materials").createSignedUploadUrl(path);
    if (error) return NextResponse.json({ error: `Storage: ${error.message}` }, { status: 500 });

    const { data: { publicUrl } } = adminClient.storage.from("materials").getPublicUrl(path);

    return NextResponse.json({ path, token: data.token, publicUrl });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
