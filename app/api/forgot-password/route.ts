import { NextResponse } from "next/server";

// 이메일만으로 임시 비밀번호를 발급해 화면에 보여주던 방식은 본인 확인이 없어
// 계정 탈취에 악용될 수 있어 중단했다. 다음 기수 전에 이메일 인증 방식으로 다시 만든다.
export async function POST() {
  return NextResponse.json(
    { error: "비밀번호 찾기는 현재 운영자 문의로만 가능해요. 인스타그램 DM으로 문의해주세요." },
    { status: 410 }
  );
}
