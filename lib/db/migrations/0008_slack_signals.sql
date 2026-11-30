-- 슬랙 새 메시지 신호. 열린 받은편지함이 어느 대화를 다시 조회할지 알려 주는 용도다.
-- 메시지 본문·발신자·첨부는 담지 않고 대화 ID와 스레드 시각만 짧게 두며, 10분이 지나면 지운다(ADR 0018).
create table "slack_signals" (
  "id" bigserial primary key,
  "user_id" text not null references "users" ("id") on delete cascade,
  "channel_id" text not null,
  "thread_ts" text,
  "created_at" timestamptz not null default now()
);

create index "slack_signals_user_id_idx" on "slack_signals" ("user_id", "id");
