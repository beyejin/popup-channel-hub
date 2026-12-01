# 데이터베이스 설계 초안

- 상태: `proposed` · Gmail 메시지 저장과 상대 변경 API, Gmail·Slack 받은편지함 연결은 구현했다. Gmail·Slack 병행 실제 계정 시험, Slack 신원 메타데이터 저장 정책, 대화방 배치와 카카오톡·인스타그램 연결은 미완료
- 대상: 네 채널의 원문을 사람별 또는 방별로 모아 보는 MVP
- 관련: [PRD](prd.md), [TSD](TSD.md), [DB 선택 ADR](adr/data-identity/0007-데이터베이스-저장-방식.md), [테스트](TEST_CASE.md)

## 1. 왜 필요한가

가져온 메시지와 채널별 신원, 사용자가 연결한 같은 사람 정보를 저장해 다시 열고, 새 메시지를 합치고, 검색하기 위해서다. DB 없이 매번 원본 채널에서 조회하는 것도 가능하지만 이 작업을 반복해야 한다. DB가 채널 연결 자체를 해결하지는 않는다.

**저장소:** 웹 MVP의 DB는 Supabase PostgreSQL(서울 리전)이다([ADR 0007](adr/data-identity/0007-데이터베이스-저장-방식.md)). Supabase는 DB 호스팅으로만 쓰고 로그인은 Better Auth로 한다([ADR 0011](adr/data-identity/0011-Google-계정-로그인.md)). 사용자·연결·메시지 표는 마이그레이션 0001~0004에 있고, 사람 묶음 표와 연결 API는 0005에 추가한다. Slack 메시지는 저장하지 않으며 Slack 신원 메타데이터 보관은 정책 확인 전 미구현이다. Beeper처럼 기기 내 저장도 대안이지만, 기기간 대화 동기화는 별도 설계가 필요하다. [Beeper 안내](https://beeper.helpjuice.com/en_US/troubleshooting/beeper-on-device-vs-beeper-cloud-what-goes-to-beeper-servers)

## 2. 데이터 관계

```mermaid
erDiagram
    users ||--o{ connections : "연결"
    users ||--o{ contacts : "상대"
    connections ||--o{ identities : "채널별 신원"
    contacts ||--o{ identities : "같은 사람 연결"
    connections ||--o{ conversations : "원본 대화"
    conversations ||--o{ messages : "포함"
    messages ||--o{ message_participants : "발신/수신/참조"
    identities ||--o{ message_participants : "참여"
    contacts ||--o{ message_contacts : "사람별 표시"
    messages ||--o{ message_contacts : "원본은 하나"
```

## 3. 테이블

모든 ID는 내부 UUID이며, `created_at`, `updated_at`은 UTC 시각이다. 아래는 구현을 위한 논리 설계다. 로그인 표(`users`, `sessions`, `accounts`, `verifications`)는 Better Auth 스키마로 만들었다([0001_auth.sql](../lib/db/migrations/0001_auth.sql)). Better Auth 표는 ID가 텍스트이고 열 이름이 camelCase다. `auth_subject`는 `accounts`의 `providerId`·`accountId`에 해당한다. 로그인용 Google 토큰은 저장하지 않는다. `connections`는 [0002_connections.sql](../lib/db/migrations/0002_connections.sql)로 만들었고 `status`는 `connected`(토큰만 저장), `importing`, `done`, `failed`다. Gmail 기간과 실패 복구 값은 [0006_gmail_import_policy.sql](../lib/db/migrations/0006_gmail_import_policy.sql)에, 메시지의 광고·알림 표시 `is_bulk`(기본 false)는 [0007_message_bulk.sql](../lib/db/migrations/0007_message_bulk.sql)에 있다. 슬랙 새 메시지 신호 `slack_signals`는 [0008_slack_signals.sql](../lib/db/migrations/0008_slack_signals.sql)에 있다. `identities`, `conversations`, `messages`, `message_participants`는 [0003_messages.sql](../lib/db/migrations/0003_messages.sql)로 만들었다. 공통 메시지 형식에 맞춰 참여자 역할에 `bcc`를, 메시지에 첨부 이름 `attachment_names`를 더했다. 메시지 유일 키는 `(connection_id, conversation_id, external_id)`이고, 연결을 지우면 그 연결의 데이터가 함께 지워진다. `contacts`·`message_contacts`·`merge_rejections`와 기존 신원의 기본 상대 연결은 [0005_contact_groups.sql](../lib/db/migrations/0005_contact_groups.sql)에 있다. 마이그레이션은 `npm run db:migrate`로 적용한다. `?`는 값이 없을 수 있음을 뜻한다.

| 테이블                 | 필드                                                                                                                                                                                                                          | 용도와 제약                                                                                                                                                                                                                                                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`                | `id`, `auth_subject`, `created_at`                                                                                                                                                                                            | 서비스 사용자. 인증 제공자의 `auth_subject`는 유일하다. 구체적인 인증 방식은 PRD 가정이다.                                                                                                                                                                                                                                |
| `connections`          | `id`, `user_id`, `channel`, `external_account_id?`, `status`, `encrypted_credentials?`, `sync_cursor?`, `import_period_months`, `import_failure_kind?`, `import_failure_count`, `last_synced_at?`, `created_at`, `updated_at` | 사용자의 채널 계정/워크스페이스 연결. `channel`: gmail, slack, kakao, instagram. 계정 ID가 있으면 사용자·채널·계정 기준으로 중복을 막는다. Gmail 기간은 1~120개월(기본 3개월)이며, 일시 실패는 최대 3회 자동 시도 후 `retry_exhausted`, 권한 실패는 `reauth_required`로 기록한다. 자격 증명은 필요한 경우에만 암호화한다. |
| `slack_signals`        | `id`, `user_id`, `channel_id`, `thread_ts?`, `created_at`                                                                                                                                                                     | 열린 받은편지함에 새 슬랙 메시지를 알리는 신호. 본문·발신자·첨부는 담지 않으며 10분 뒤 지운다. 사용자를 지우거나 슬랙 연결을 해제하면 함께 지운다(ADR 0018)                                                                                                                                                               |
| `contacts`             | `id`, `user_id`, `display_name`, `created_at`, `updated_at`                                                                                                                                                                   | 사용자가 보는 사람. 이름이 같다는 이유만으로 자동 병합하지 않는다.                                                                                                                                                                                                                                                        |
| `identities`           | `id`, `user_id`, `connection_id`, `contact_id`, `external_id?`, `display_name`, `created_at`, `updated_at`                                                                                                                    | 채널별 상대 신원. ID는 연결 범위에서만 의미가 있다. `contact_id`로 여러 채널 신원을 한 사람에 연결한다. 안정적인 원본 ID가 없으면 자동 병합하지 않는다.                                                                                                                                                                   |
| `conversations`        | `id`, `user_id`, `connection_id`, `external_id?`, `kind`, `title?`, `contact_id?`, `import_cursor?`, `created_at`, `updated_at`                                                                                               | 원본 채널의 대화 또는 방. `kind`는 `direct`, `group`, `channel`, `email_thread`. 방별 목록과 스레드 표시를 위한 원본 단위다. `contact_id`는 사용자가 이 대화방을 넣은 상대이며 대화방 하나는 한 상대에만 넣는다. `import_cursor`는 처음 가져오기를 이어서 하기 위한 위치다.                                               |
| `messages`             | `id`, `user_id`, `connection_id`, `conversation_id`, `external_id?`, `source_thread_id?`, `sender_identity_id?`, `direction`, `subject?`, `body_text?`, `source_url?`, `is_bulk`, `sent_at`, `created_at`, `updated_at`       | 원문 텍스트와 출처. `direction`: `sent`, `received`, `unknown`. 제목은 이메일에만 있을 수 있다. 텍스트가 없는 파일·사진 메시지는 본문이 비어 있을 수 있다. `source_thread_id`는 원본 채널의 스레드 ID이며 연결 범위에서 해석한다.                                                                                         |
| `message_participants` | `message_id`, `identity_id`, `role`                                                                                                                                                                                           | 메일 발신자·To·CC를 보존한다. `role`: `sender`, `to`, `cc`. `(message_id, identity_id, role)` 유일. 모르는 참여자는 추측하지 않는다.                                                                                                                                                                                      |
| `message_contacts`     | `user_id`, `message_id`, `contact_id`                                                                                                                                                                                         | 한 메일을 여러 상대에게 보여 주기 위한 사용자 범위 연결. `(message_id, contact_id)` 유일. 그룹/채널 메시지는 개인 대화에 자동 편입하지 않는다.                                                                                                                                                                            |
| `merge_rejections`     | `user_id`, `identity_id`, `rejected_identity_id`, `created_at`                                                                                                                                                                | 사용자가 거절한 합칠 후보의 신원 쌍. 같은 신원 쌍은 다시 후보로 보여 주지 않는다.                                                                                                                                                                                                                                         |

### 원본 식별자와 중복

- 안정적인 원본 메시지 ID가 있는 채널은 `(connection_id, 외부 메시지 ID)`를 유일하게 유지한다. 단, ID가 **방 안에서만** 유일한 채널이면 원본 방 ID도 유일 키에 포함한다. 실제 채널별 키 규칙이 정해지기 전에는 하나의 공통 DB 제약으로 확정하지 않는다.
- 원본 ID가 없는 경우 이름·내용·시간만으로 두 메시지가 같다고 단정하지 않는다. 수집 경로별 안정적인 식별자 또는 중복 처리 방식을 정할 때까지 자동 병합을 보류한다. 특히 카톡 화면에서 읽은 데이터의 식별자는 미정이다.
- 같은 이메일을 여러 상대에 표시할 때 `messages`는 한 행만 두고 `message_contacts`에 상대별 연결을 둔다. CC는 `message_participants`에서 보여 주되 상대별 표시 연결을 자동으로 만들지 않는다.
- 메일 답장 묶음, 슬랙 스레드는 원본 식별자를 보존한다. 채널별 실제 ID의 유일 범위와 수정·삭제 이벤트는 연결 방식별로 확인한다.

## 4. 주요 흐름

1. **연결:** 사용자별 `connections`를 만들고 권한 및 수집 상태를 기록한다.
2. **가져오기:** 원본 방과 신원, 메시지와 참여자를 저장한다. 안정적인 원본 키가 있으면 같은 메시지를 갱신한다. 메시지 저장과 커서 갱신은 같은 트랜잭션에서 처리해 일부 실패 시 재시도한다.
3. **사람 연결:** 사용자가 같은 사람이라고 확인한 신원의 `contact_id`를 같은 상대에 연결한다. 기존 표시 연결도 한 트랜잭션으로 옮기고 중복을 제거한다. 합치기를 해제하면 그 신원을 새 상대로 돌리고, 그 신원의 메시지 표시 연결도 새 상대로 옮긴다. 거절한 후보는 `merge_rejections`에 남긴다.
4. **대화방 연결:** 사용자가 대화방을 넣은 상대는 `conversations.contact_id`에 둔다(`(contact_id, user_id)` 복합 외래 키, 상대가 지워지면 `contact_id`만 비운다. 마이그레이션 0010). 슬랙은 메시지를 저장하지 않으므로 방을 넣을 때 제목·종류·외부 채널 ID만 가진 `conversations` 행을 만들고, 뺄 때 메시지가 없으면 지운다. 상대를 합치면 방도 합친 상대로 옮긴다. 카카오톡 방은 연결 행이 없고 읽은 내용을 서버로 보내지 않으므로 저장하지 않는다.
5. **표시:** 상대별은 `message_contacts`, 단체 대화는 `conversations`로 조회하고 보낸 시각 최신순, 동시각은 내부 ID로 정렬한다. 페이지 경계에도 같은 정렬 조건을 쓴다.
6. **검색:** 처음에는 사용자 범위 안에서 상대 이름과 제목·본문을 부분 일치 검색한다. 데이터가 늘어나면 실제 검색 성능을 보고 인덱스를 추가한다.
7. **연결 해제:** 해당 연결의 메시지, 원본 방, 신원, 참여·표시 연결과 자격 증명을 삭제한다. 다른 채널의 메시지와 상대는 보존한다. 삭제할 파생 데이터와 토큰 취소 실패 처리는 [PRD 사용자와 권한](prd.md#4-사용자와-권한)에 맞춰 구현 전 구체화한다.

## 5. 안전과 운영

- 모든 사용자 데이터 조회·수정은 인증된 사용자 ID로 제한한다. 테이블 간 참조 역시 같은 사용자 소유인지 검증해 교차 참조를 막는다. DB 제약을 어떻게 강제할지는 마이그레이션에서 정의하고 격리 테스트를 한다.
- OAuth 토큰 등 자격 증명은 서버에서 암호화하고 키는 DB와 분리한다. 로그와 Git 저장소에 토큰이나 실제 대화 원문을 남기지 않고, 클라이언트에 토큰을 보내지 않는다. DB는 Supabase PostgreSQL(서울 리전)에 두고 서버에서만 접근한다([ADR 0007](adr/data-identity/0007-데이터베이스-저장-방식.md)). 본문은 호스팅의 저장 암호화와 TLS에 맡기고, 토큰만 앱에서 따로 암호화한다. 백업은 호스팅 기본 백업을 쓰며, 삭제한 데이터도 백업 보관 기간 동안 남을 수 있다.
- 데이터는 채널이 연결된 동안 보관한다. 연결을 해제하면 그 채널 데이터를, 탈퇴하면 사용자의 모든 데이터를 한 트랜잭션으로 지운다(TC-S77).
- 연결·보관 방식은 각 채널의 API 권한 및 정책 조건을 확인한 후 적용한다. Slack 저장 가능 범위와 인스타그램 계정 유형·권한은 아직 확정되지 않았다.
- 메시지에는 첨부 파일 이름만 저장하고, 화면에서 확장자로 종류를 표시한다. 첨부 바이너리는 가져오거나 저장하지 않는다. 원본 파일의 수정·삭제 반영은 MVP 범위가 아니다.
- 인덱스 제안: `messages(user_id, sent_at DESC, id DESC)`, `message_contacts(contact_id, message_id)`, `conversations(connection_id, external_id)` 등. 실제 쿼리와 키 범위를 확정한 뒤 실행 계획으로 검증한다.

## 6. 후속 기능과 미결정

주제 분류는 MVP에서 제외하므로 테이블을 만들지 않는다. 나중에 사람별 대화 안의 필터로 넣을 때, 필터 데이터와 채널 연결 삭제 시 함께 지울 데이터를 따로 설계한다. 요약 기능은 MVP에서 제외한다. 메시지 편집·삭제 동기화와 실제 첨부 내용 미리보기는 MVP 범위가 아니다.

- 카톡·인스타그램의 연결 방식과 안정적인 원본 ID, 접근 가능 계정
- 이메일 다중 수신 및 채널별 동일인 연결·해제의 실제 UX
- Slack 등 각 채널 데이터의 저장 조건과 보관 기간
- 검색 방식(데이터가 늘었을 때의 인덱스), 자격 증명 키 보관 위치와 교체 방식
