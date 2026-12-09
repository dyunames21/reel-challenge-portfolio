import { NextRequest, NextResponse } from "next/server";
import { sendPushToUser } from "@/lib/push";

export async function POST(req: NextRequest) {
  const { user_id, title, body, url } = await req.json();
  if (!user_id || !title) return NextResponse.json({ error: "missing fields" }, { status: 400 });

  const sent = await sendPushToUser(user_id, { title, body, url });
  return NextResponse.json({ sent });
}
