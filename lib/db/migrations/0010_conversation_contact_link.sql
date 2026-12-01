-- 사용자가 대화방을 넣은 상대. 상대가 지워지면 방만 상대 목록으로 돌아간다(contact_id만 비운다).
alter table "conversations"
  add constraint "conversations_contact_user_fk"
    foreign key ("contact_id", "user_id") references "contacts" ("id", "user_id")
    on delete set null ("contact_id");

create index "conversations_contact_id_idx" on "conversations" ("user_id", "contact_id")
  where "contact_id" is not null;
