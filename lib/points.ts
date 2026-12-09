import type { SupabaseClient } from "@supabase/supabase-js";

// profiles.total_points / credit_count는 여러 화면에서 동시에 "읽고 더해서 쓰는"
// 방식으로 갱신되어 왔음 — 두 사용자가 거의 동시에 포인트를 얻으면 한쪽 갱신이
// 유실될 수 있음. 아래는 매 시도마다 "읽었던 값이 그대로일 때만" 갱신에 성공하는
// 낙관적 동시성 제어(compare-and-swap)로, 값이 그 사이 바뀌었으면 최신값으로 재시도한다.
async function casUpdate(
  supabase: SupabaseClient,
  userId: string,
  column: "total_points" | "credit_count",
  delta: number,
  maxRetries = 5
): Promise<number> {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const { data: prof } = await supabase.from("profiles").select(column).eq("id", userId).single();
    const current = (prof as Record<string, number> | null)?.[column] ?? 0;
    const next = Math.max(0, current + delta);
    const { data: updated } = await supabase
      .from("profiles")
      .update({ [column]: next })
      .eq("id", userId)
      .eq(column, current)
      .select("id");
    if (updated && updated.length > 0) return next;
  }
  // 재시도를 모두 소진한 극히 드문 경우: 마지막으로 읽은 값 기준으로 강제 반영
  const { data: prof } = await supabase.from("profiles").select(column).eq("id", userId).single();
  const current = (prof as Record<string, number> | null)?.[column] ?? 0;
  const next = Math.max(0, current + delta);
  await supabase.from("profiles").update({ [column]: next }).eq("id", userId);
  return next;
}

export async function addPoints(supabase: SupabaseClient, userId: string, delta: number): Promise<number> {
  return casUpdate(supabase, userId, "total_points", delta);
}

export async function addCredits(supabase: SupabaseClient, userId: string, delta: number): Promise<number> {
  return casUpdate(supabase, userId, "credit_count", delta);
}
