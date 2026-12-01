-- 만료 신호를 사용자와 무관하게 주기적으로 지우는 쿼리(created_at 기준)가 전체 표를 읽지 않게 한다.
create index "slack_signals_created_at_idx" on "slack_signals" ("created_at");
