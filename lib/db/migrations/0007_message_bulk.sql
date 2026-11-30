-- 광고·알림 메일 표시. 기존 메일은 다시 가져오면 값이 채워진다.
alter table "messages" add column "is_bulk" boolean not null default false;
