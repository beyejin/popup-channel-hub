-- Gmail 처음 가져오기를 페이지 단위로 재개한다.
alter table "connections"
  add column "import_cursor" text,
  add column "import_since" timestamptz;
