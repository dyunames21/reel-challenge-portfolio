# 권한 설계 요약

데이터베이스 스키마와 정책 파일은 공개하지 않았습니다. 이 문서는 실제 적용된 Supabase RLS 정책을 값 없이 요약한 것입니다.

## 원칙

- 클라이언트는 공개 키(anon key)만 사용합니다. 데이터 접근은 전부 Postgres RLS로 통제합니다.
- 관리자 권한이 필요한 작업(비밀번호 재설정, 자료 업로드, 제출 삭제)은 서버 API 라우트에서 service role로 처리합니다.
- 권한 판정 함수 `is_admin()`, `is_approved()`, `my_challenge_ids()`는 `SECURITY DEFINER`로 만들어, 정책 안에서 profiles를 다시 조회할 때 생기는 재귀를 피합니다.
- 회원가입 직후는 승인 대기(pending) 상태입니다. 운영자가 승인하기 전에는 다른 참가자 데이터를 볼 수 없습니다.

## 테이블별 조회 정책

| 테이블 | 조회 가능한 사람 |
|---|---|
| profiles | 본인, 관리자, 승인된 회원. `email` 컬럼은 컬럼 권한으로 클라이언트 조회를 막고, 서버(service role)만 읽습니다. |
| submissions, missions, mvp_awards | 같은 기수 멤버(`my_challenge_ids()`), 관리자 |
| comments | 승인된 회원, 본인, 관리자 |
| consulting_posts | 본인, 관리자. 다른 승인 회원에게는 공개 글만 보입니다. |
| credit_logs, feedback_requests, lecture_access_requests, notifications | 본인, 관리자 |
| lectures, materials | 승인된 회원 |
| challenges | 내가 속한 기수, 현재 활성 기수(가입 화면용), 관리자 |

## 쓰기 제한

- profiles는 본인 행만 수정할 수 있지만, 권한 컬럼(`role`, `approval_status`, `approved_at`)과 포인트 컬럼(`total_points`, `credit_count`, 스트릭)은 트리거로 막아 관리자만 바꿀 수 있습니다. 클라이언트가 profiles를 직접 만들면 항상 `member` / `pending` / 0점으로 저장됩니다.
- 이 보호 트리거들은 `SECURITY INVOKER`로 둡니다. `SECURITY DEFINER`로 만들면 함수 안에서 `current_user`가 호출자가 아니라 함수 소유자가 되어 "일반 사용자 요청인가" 검사가 항상 통과해 버리기 때문입니다(실제로 처음 이렇게 만들었다가 테스트에서 잡았습니다). 관리자 여부는 `auth.uid()` 기준의 `is_admin()`으로 판별합니다.
- 제출물의 승인 상태와 포인트, 댓글의 베스트 여부도 클라이언트가 직접 정할 수 없습니다.
- 포인트·피드백권 증감은 `SECURITY DEFINER` 함수와 트리거에서만 일어나고, 함수는 인자가 아니라 `auth.uid()`로 호출자를 판별합니다.
- 비밀번호 재설정은 본인 확인 수단이 생길 때까지 운영자 문의로만 처리합니다.

## 집계용 RPC

- `consulting_count_since(since)`: 상담 정원을 계산할 때 다른 사람 신청서를 읽지 않고 개수만 돌려줍니다.

## 감사 이력

운영이 끝난 뒤 정책을 점검해, 과도하게 열려 있던 조회 정책과 본인 권한 컬럼을 스스로 바꿀 수 있던 쓰기 정책을 찾아 위처럼 고쳤습니다. 비로그인 상태와 승인 전 상태에서 공개 키로 REST API를 직접 호출해, 차단된 것을 다시 확인했습니다.
