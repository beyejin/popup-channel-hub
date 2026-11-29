-- 채널 연결(DATABASE.md 3장 connections). 토큰은 lib/db/tokens.ts로 암호화해 둔다.
create table "connections" (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" text not null references "users" ("id") on delete cascade,
  "channel" text not null check ("channel" in ('gmail', 'slack', 'kakao', 'instagram')),
  "external_account_id" text,
  "status" text not null check ("status" in ('connected', 'importing', 'done', 'failed')),
  "encrypted_credentials" text,
  "sync_cursor" text,
  "last_synced_at" timestamptz,
  "created_at" timestamptz not null default now(),
  "updated_at" timestamptz not null default now(),
  unique ("user_id", "channel", "external_account_id")
);

create index "connections_user_id_idx" on "connections" ("user_id");
