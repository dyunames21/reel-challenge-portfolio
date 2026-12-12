import type { SupabaseClient } from "@supabase/supabase-js";

export type TopLevelComment = { id: string; user_id: string; submission_id: string; created_at: string };

/**
 * 주어진 제출물들에 달린 최상위 댓글(피드백)을 빠짐없이 가져온다.
 * - 예전처럼 "이번 달 + limit(500)"으로 가져오면 기수가 달을 넘기거나 댓글이 500개를 넘을 때 집계가 틀어졌다.
 * - 제출물 ID를 나눠서 조회해 URL 길이·행 수 제한을 피한다.
 */
export async function fetchTopLevelComments(
  supabase: SupabaseClient,
  submissionIds: string[],
  range?: { from?: string; to?: string }
): Promise<TopLevelComment[]> {
  const CHUNK = 50;
  const chunks: string[][] = [];
  for (let i = 0; i < submissionIds.length; i += CHUNK) chunks.push(submissionIds.slice(i, i + CHUNK));

  const results = await Promise.all(chunks.map(async ids => {
    let q = supabase
      .from("comments")
      .select("id, user_id, submission_id, created_at")
      .in("submission_id", ids)
      .is("parent_comment_id", null)
      .limit(1000);
    if (range?.from) q = q.gte("created_at", range.from);
    if (range?.to) q = q.lte("created_at", range.to);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as TopLevelComment[];
  }));
  return results.flat();
}
