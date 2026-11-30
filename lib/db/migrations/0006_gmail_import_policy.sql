alter table "connections"
  add column "import_period_months" integer not null default 3 check ("import_period_months" between 1 and 120),
  add column "import_failure_kind" text check ("import_failure_kind" in ('retryable', 'reauth_required', 'retry_exhausted')),
  add column "import_failure_count" integer not null default 0 check ("import_failure_count" >= 0);
