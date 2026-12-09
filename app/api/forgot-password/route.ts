import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const adminClient = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function generateTempPassword() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

export async function POST(req: NextRequest) {
  const { email } = await req.json();
  if (!email) return NextResponse.json({ error: "이메일을 입력해주세요." }, { status: 400 });

  const emailTrimmed = email.trim().toLowerCase();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("id, email")
    .eq("email", emailTrimmed)
    .maybeSingle();

  if (!profile) {
    // 존재 여부 노출하지 않기 위해 동일 메시지
    return NextResponse.json({ error: "등록된 이메일을 찾을 수 없어요." }, { status: 404 });
  }

  const tempPassword = generateTempPassword();

  const { error } = await adminClient.auth.admin.updateUserById(profile.id, { password: tempPassword });
  if (error) return NextResponse.json({ error: "비밀번호 재설정에 실패했어요. 다시 시도해주세요." }, { status: 500 });

  return NextResponse.json({ tempPassword });
}
