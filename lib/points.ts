import type { SupabaseClient } from "@supabase/supabase-js";

// 포인트·피드백권 증감은 전부 DB 함수(SECURITY DEFINER)에서 한 트랜잭션으로 처리한다.
// 클라이언트는 "무슨 일이 일어났는지"만 알리고, 지급 여부·금액·이력 기록은 서버가 판단한다.
// - 제출물 승인/반려/삭제에 따른 포인트: submissions 트리거
// - 베스트 피드백 작성자 ±30P: comments.is_best 트리거
// - 피드백 삭제 시 롤백: comments 삭제 트리거
// - profiles의 포인트·크레딧 컬럼은 관리자 외 클라이언트가 직접 바꿀 수 없다(트리거로 차단)

export type FeedbackReward = {
  points_awarded: number;
  credit_awarded: boolean;
  total_points: number;
  credit_count: number;
  week_count: number | null;
};

/** 방금 작성한 피드백(댓글)에 대한 보상을 요청한다. 제출물당 첫 피드백만 +30P, 주간 5개마다 피드백권 +1 */
export async function rewardFeedback(supabase: SupabaseClient, commentId: string): Promise<FeedbackReward> {
  const { data, error } = await supabase.rpc("reward_feedback", { p_comment_id: commentId });
  if (error) throw error;
  return data as FeedbackReward;
}

/** 베스트 피드백 선정/변경/취소. 호출자가 제출물 주인이어야 한다 */
export async function toggleBestFeedback(
  supabase: SupabaseClient,
  commentId: string
): Promise<{ result: "set" | "changed" | "unset"; owner_points: number | null }> {
  const { data, error } = await supabase.rpc("toggle_best_feedback", { p_comment_id: commentId });
  if (error) throw error;
  return data as { result: "set" | "changed" | "unset"; owner_points: number | null };
}

/** 관리자: 운영자 피드백 신청 반려 + 피드백권 환불 + 이력 기록 */
export async function adminRejectFeedbackRequest(supabase: SupabaseClient, requestId: string): Promise<void> {
  const { error } = await supabase.rpc("admin_reject_feedback_request", { p_request_id: requestId });
  if (error) throw error;
}
