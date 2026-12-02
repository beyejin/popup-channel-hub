import { afterEach, describe, expect, it, vi } from "vitest";
import { isCronRequest } from "../lib/auth/cron";
import {
  createGmailApi,
  GmailApiError,
  GmailDeadlineError,
  PAGE_SIZE,
  type GmailApi,
  type GmailMessage,
} from "../lib/connections/gmail/api";
import { toImportBatch } from "../lib/connections/gmail/convert";
import { disconnectGmail } from "../lib/connections/gmail/disconnect";
import {
  importRecent,
  classifyImportFailure,
  importSince,
  type ImportCheckpoint,
  type ImportStore,
} from "../lib/connections/gmail/import";
import { syncChanges } from "../lib/connections/gmail/sync";
import { mergeImport, type MessageStore } from "../lib/messages";

const ME = "me@example.com";
const NOW = new Date("2026-11-30T00:00:00Z");
const SECRET_BODY = "비밀 본문 내용";

function b64(text: string) {
  return Buffer.from(text, "utf8").toString("base64url");
}

function gmailMessage(input: {
  id: string;
  sentAt: string;
  from: string;
  to: string;
  cc?: string;
  subject?: string;
  body?: string;
}): GmailMessage {
  const headers = [
    { name: "From", value: input.from },
    { name: "To", value: input.to },
    { name: "Subject", value: input.subject ?? "가벽 견적" },
  ];
  if (input.cc !== undefined) headers.push({ name: "Cc", value: input.cc });
  return {
    id: input.id,
    threadId: `t-${input.id}`,
    internalDate: String(Date.parse(input.sentAt)),
    payload: {
      mimeType: "multipart/mixed",
      headers,
      parts: [
        { mimeType: "text/plain", body: { data: b64(input.body ?? "안녕하세요") } },
        { mimeType: "application/pdf", filename: "견적서.pdf", body: { attachmentId: "a1" } },
      ],
    },
  };
}

const ONE_MONTH = gmailMessage({
  id: "g1",
  sentAt: "2026-10-30T01:00:00Z",
  from: '"가나 스튜디오" <pm-a@example.com>',
  to: ME,
  cc: "다라 <cc@example.com>",
});
const TWO_MONTHS = gmailMessage({
  id: "g2",
  sentAt: "2026-09-30T01:00:00Z",
  from: `나 <${ME}>`,
  to: "pm-a@example.com",
});
const FOUR_MONTHS = gmailMessage({
  id: "g4",
  sentAt: "2026-07-30T01:00:00Z",
  from: "pm-a@example.com",
  to: ME,
});

function fakeGmail(
  messages: GmailMessage[],
  failOn?: string,
  history: GmailApi["listHistory"] = () => Promise.resolve({ messageIds: [], historyId: "h-1" }),
  page: (pageToken?: string) => Promise<{ messageIds: string[]; nextPageToken?: string }> = () =>
    Promise.resolve({ messageIds: messages.map((m) => m.id) }),
): GmailApi {
  return {
    listMessagePage: (_query, pageToken) => page(pageToken),
    getMessage: (id) => {
      if (id === failOn) return Promise.reject(new Error(`Gmail 500 (${SECRET_BODY})`));
      const found = messages.find((m) => m.id === id);
      return found ? Promise.resolve(found) : Promise.reject(new Error("없음"));
    },
    getAttachment: () => Promise.reject(new Error("없음")),
    getHistoryId: () => Promise.resolve("h-1"),
    listHistory: history,
  };
}

function memoryStore(periodMonths = 3) {
  let data: MessageStore = { identities: [], conversations: [], messages: [] };
  const statuses: string[] = [];
  const cursors: (string | undefined)[] = [];
  const failureKinds: string[] = [];
  let checkpoint: ImportCheckpoint | null = null;
  const store: ImportStore = {
    setStatus: (status, cursor) => {
      statuses.push(status);
      cursors.push(cursor);
      return Promise.resolve();
    },
    getImportPeriodMonths: () => Promise.resolve(periodMonths),
    saveBatch: (batch) => {
      data = mergeImport(data, batch);
      return Promise.resolve();
    },
    getImportCheckpoint: () => Promise.resolve(checkpoint),
    saveImportCheckpoint: (next) => {
      checkpoint = next;
      return Promise.resolve();
    },
    recordFailure: (kind) => {
      failureKinds.push(kind);
      statuses.push("failed");
      return Promise.resolve();
    },
  };
  return {
    store,
    statuses,
    cursors,
    failureKinds,
    data: () => data,
    checkpoint: () => checkpoint,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Gmail 변환", () => {
  it("TC-S92 빈 일반 텍스트 대신 HTML 본문을 가져온다", () => {
    const message = gmailMessage({
      id: "html",
      sentAt: "2026-12-01T00:00:00Z",
      from: "a@example.com",
      to: ME,
    });
    message.payload.parts = [
      { mimeType: "text/plain", body: { data: "" } },
      { mimeType: "text/html", body: { data: b64("<div>안녕하세요</div><div>답장입니다.</div>") } },
    ];
    const result = toImportBatch([message], { connectionId: "c", myAddress: ME });
    expect(result.messages[0]?.bodyText).toBe("안녕하세요\n답장입니다.");
  });
  it("보낸 사람·받는 사람·참조, 본문, 첨부 이름과 방향을 바꾼다", () => {
    const batch = toImportBatch([ONE_MONTH, TWO_MONTHS], { connectionId: "c1", myAddress: ME });
    const received = batch.messages.find((m) => m.externalId === "g1");
    const sent = batch.messages.find((m) => m.externalId === "g2");

    expect(received?.direction).toBe("received");
    expect(sent?.direction).toBe("sent");
    expect(received?.bodyText).toBe("안녕하세요");
    expect(received?.attachments).toEqual([{ name: "견적서.pdf" }]);
    expect(received?.participants.map((p) => p.role).sort()).toEqual(["cc", "sender", "to"]);
    expect(batch.identities.find((i) => i.externalId === "pm-a@example.com")?.displayName).toBe(
      "가나 스튜디오",
    );
    expect(batch.conversations.map((c) => c.kind)).toEqual(["email_thread", "email_thread"]);
  });
});

describe("TC-S43 Gmail 첨부 미리보기 API", () => {
  it("메시지 첨부 ID를 읽기 토큰으로 조회한다", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ data: "cGRm", size: 3 }), { status: 200 }));
    const api = createGmailApi("test-access-token", { fetch });
    const getAttachment = (
      api as unknown as {
        getAttachment: (
          messageId: string,
          attachmentId: string,
        ) => Promise<{
          data?: string;
          size?: number;
        }>;
      }
    ).getAttachment;

    await expect(getAttachment("message/1", "part+1")).resolves.toEqual({
      data: "cGRm",
      size: 3,
    });
    expect(fetch).toHaveBeenCalledWith(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/message%2F1/attachments/part%2B1",
      expect.objectContaining({ headers: { authorization: "Bearer test-access-token" } }),
    );
  });
});

describe("TC-S61 광고·알림 메일 표시", () => {
  const base = (id: string, from: string) =>
    gmailMessage({ id, sentAt: "2026-11-29T01:00:00Z", from, to: ME });

  it("프로모션·소셜·업데이트 라벨과 수신 거부 헤더가 있는 받은 메일에 isBulk를 붙인다", () => {
    const promo = { ...base("p1", "news@example.com"), labelIds: ["CATEGORY_PROMOTIONS"] };
    const social = { ...base("p2", "sns@example.com"), labelIds: ["INBOX", "CATEGORY_SOCIAL"] };
    const updates = { ...base("p3", "bot@example.com"), labelIds: ["CATEGORY_UPDATES"] };
    const unsubscribe = base("p4", "list@example.com");
    unsubscribe.payload.headers?.push({
      name: "list-unsubscribe",
      value: "<mailto:u@example.com>",
    });
    const batch = toImportBatch([promo, social, updates, unsubscribe], {
      connectionId: "c1",
      myAddress: ME,
    });
    expect(batch.messages.map((message) => message.isBulk)).toEqual([true, true, true, true]);
  });

  it("일반 메일과 내가 보낸 메일에는 붙이지 않는다", () => {
    const normal = { ...base("n1", "pm-a@example.com"), labelIds: ["INBOX", "CATEGORY_PERSONAL"] };
    const sent = { ...base("n2", ME), labelIds: ["CATEGORY_PROMOTIONS"] };
    const batch = toImportBatch([normal, sent], { connectionId: "c1", myAddress: ME });
    expect(batch.messages.map((message) => "isBulk" in message)).toEqual([false, false]);
  });
});

describe("Gmail 처음 가져오기", () => {
  it("TC-S50 3개월 전 날짜가 대상 달에 없으면 그 달의 마지막 날로 맞춘다", () => {
    expect(importSince(new Date("2026-05-31T12:30:00Z")).toISOString()).toBe(
      "2026-02-28T12:30:00.000Z",
    );
  });

  it("TC-S52 저장된 기간 설정에 맞춰 이전 메일까지 다시 가져온다", async () => {
    const { store, data } = memoryStore(5);

    await importRecent({
      gmail: fakeGmail([ONE_MONTH, TWO_MONTHS, FOUR_MONTHS]),
      store,
      connectionId: "c1",
      myAddress: ME,
      now: NOW,
    });

    expect(
      data()
        .messages.map((message) => message.externalId)
        .sort(),
    ).toEqual(["g1", "g2", "g4"]);
    expect(importSince(NOW, 5).toISOString()).toBe("2026-06-30T00:00:00.000Z");
  });

  it("TC-S01 최근 3개월의 받은 메일과 보낸 메일만 저장하고 상태가 완료가 된다", async () => {
    const { store, statuses, data } = memoryStore();

    await importRecent({
      gmail: fakeGmail([ONE_MONTH, TWO_MONTHS, FOUR_MONTHS]),
      store,
      connectionId: "c1",
      myAddress: ME,
      now: NOW,
    });

    expect(
      data()
        .messages.map((m) => m.externalId)
        .sort(),
    ).toEqual(["g1", "g2"]);
    expect(
      data()
        .messages.map((m) => m.direction)
        .sort(),
    ).toEqual(["received", "sent"]);
    expect(statuses).toEqual(["importing", "done"]);
  });

  it("TC-S02 같은 메일을 다시 가져와도 한 번만 저장한다", async () => {
    const { store, data } = memoryStore();
    const input = {
      gmail: fakeGmail([ONE_MONTH, TWO_MONTHS]),
      store,
      connectionId: "c1",
      myAddress: ME,
      now: NOW,
    };

    await importRecent(input);
    await importRecent(input);

    expect(data().messages).toHaveLength(2);
  });

  it("TC-F05 Gmail 오류가 나면 상태가 실패가 되고 로그에 본문이 남지 않는다", async () => {
    const { store, statuses, failureKinds } = memoryStore();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await importRecent({
      gmail: fakeGmail([ONE_MONTH], "g1"),
      store,
      connectionId: "c1",
      myAddress: ME,
      now: NOW,
    });

    expect(statuses).toEqual(["importing", "failed"]);
    expect(failureKinds).toEqual(["retryable"]);
    expect(JSON.stringify(log.mock.calls)).not.toContain(SECRET_BODY);
  });

  it("TC-F18 Gmail 권한 오류는 재인증이 필요하고 서버 오류는 재시도할 수 있다", () => {
    expect(classifyImportFailure(new GmailApiError(401))).toBe("reauth_required");
    expect(classifyImportFailure(new GmailApiError(403))).toBe("reauth_required");
    expect(classifyImportFailure(new GmailApiError(403, true))).toBe("retryable");
    expect(classifyImportFailure(new GmailApiError(503))).toBe("retryable");
  });

  it("TC-S42 오류 뒤에는 저장한 Gmail 페이지부터 가져오기를 이어간다", async () => {
    const { store, data, checkpoint } = memoryStore();
    const pageTokens: (string | undefined)[] = [];
    const page = (pageToken?: string) => {
      pageTokens.push(pageToken);
      return Promise.resolve(
        pageToken === "page-2"
          ? { messageIds: ["g2"] }
          : { messageIds: ["g1"], nextPageToken: "page-2" },
      );
    };

    await importRecent({
      gmail: fakeGmail([ONE_MONTH, TWO_MONTHS], "g2", undefined, page),
      store,
      connectionId: "c1",
      myAddress: ME,
      now: NOW,
    });
    expect(checkpoint()?.pageToken).toBe("page-2");
    // 서버 함수가 강제 종료되면 importing 상태와 마지막 체크포인트가 남는다.
    await store.setStatus("importing");

    await importRecent({
      gmail: fakeGmail([ONE_MONTH, TWO_MONTHS], undefined, undefined, page),
      store,
      connectionId: "c1",
      myAddress: ME,
      now: new Date("2026-12-01T00:00:00Z"),
    });

    expect(pageTokens).toEqual([undefined, "page-2", "page-2"]);
    expect(
      data()
        .messages.map((message) => message.externalId)
        .sort(),
    ).toEqual(["g1", "g2"]);
  });
});

const NEW_MAIL = gmailMessage({
  id: "g-new",
  sentAt: "2026-11-29T09:00:00Z",
  from: "pm-a@example.com",
  to: ME,
});

describe("Gmail 새 메일 동기화", () => {
  it("TC-S39 마지막 시작점 이후 새 메일만 더하고 시작점을 바꾼다", async () => {
    const { store, statuses, cursors, data } = memoryStore();
    const gmail = fakeGmail([ONE_MONTH], undefined, (start) =>
      Promise.resolve(
        start === "h-1"
          ? { messageIds: ["g-new", "g-deleted"], historyId: "h-2" }
          : { messageIds: [], historyId: start },
      ),
    );
    const input = { gmail, store, connectionId: "c1", myAddress: ME, now: NOW };
    await importRecent(input);
    expect(data().messages.map((m) => m.externalId)).toEqual(["g1"]);
    gmail.getMessage = (id) =>
      id === "g-deleted"
        ? Promise.reject(new GmailApiError(404))
        : fakeGmail([ONE_MONTH, NEW_MAIL]).getMessage(id);

    await syncChanges({ ...input, cursor: "h-1" });

    expect(
      data()
        .messages.map((m) => m.externalId)
        .sort(),
    ).toEqual(["g-new", "g1"]);
    expect(statuses.at(-1)).toBe("done");
    expect(cursors.at(-1)).toBe("h-2");
  });

  it("TC-S40 시작점이 만료되면 최근 3개월을 다시 가져온다", async () => {
    const { store, statuses, data } = memoryStore();
    const gmail = fakeGmail([ONE_MONTH, FOUR_MONTHS], undefined, () =>
      Promise.reject(new GmailApiError(404)),
    );

    await syncChanges({ gmail, store, connectionId: "c1", myAddress: ME, now: NOW, cursor: "old" });

    expect(data().messages.map((m) => m.externalId)).toEqual(["g1"]);
    expect(statuses).toEqual(["importing", "done"]);
  });
});

describe("Gmail 연결 해제", () => {
  it("TC-S18 토큰 취소를 요청하고, 취소가 실패해도 연결 데이터를 지운다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const revoked: string[] = [];
    let deleted = false;

    await disconnectGmail({
      refreshTokens: ["t1", "t2"],
      revoke: (token) => {
        revoked.push(token);
        return token === "t2" ? Promise.reject(new Error("이미 취소됨")) : Promise.resolve();
      },
      deleteConnections: () => {
        deleted = true;
        return Promise.resolve();
      },
    });

    expect(revoked).toEqual(["t1", "t2"]);
    expect(deleted).toBe(true);
  });
});

describe("동기화 크론 호출 확인", () => {
  it("TC-F14 비밀값이 없거나 다르면 막는다", () => {
    expect(isCronRequest("Bearer s3cret", "s3cret")).toBe(true);
    expect(isCronRequest(null, "s3cret")).toBe(false);
    expect(isCronRequest("Bearer wrong!", "s3cret")).toBe(false);
    expect(isCronRequest("Bearer ", "")).toBe(false);
  });
});

describe("Gmail 사용량 한도", () => {
  const rateLimited = () =>
    new Response(JSON.stringify({ error: { errors: [{ reason: "rateLimitExceeded" }] } }), {
      status: 403,
    });

  it("TC-S41 사용량 한도에 걸리면 기다렸다 다시 시도한다", async () => {
    const waits: number[] = [];
    let calls = 0;
    const api = createGmailApi("token", {
      fetch: () => {
        calls += 1;
        return Promise.resolve(
          calls < 7 ? rateLimited() : new Response(JSON.stringify({ historyId: "h-9" })),
        );
      },
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    });

    await expect(api.getHistoryId()).resolves.toBe("h-9");
    expect(waits).toEqual([1000, 2000, 4000, 8000, 16000, 32000]);
  });

  it("TC-S42 한도 대기가 마감 시각을 넘기면 기다리지 않고 마감 오류를 던진다", async () => {
    const api = createGmailApi("token", {
      fetch: () => Promise.resolve(rateLimited()),
      sleep: () => Promise.reject(new Error("기다리면 안 됨")),
      deadline: Date.now() + 500,
    });
    await expect(api.getHistoryId()).rejects.toBeInstanceOf(GmailDeadlineError);
  });

  it("TC-S42 마감 오류가 나면 실패로 세지 않고 importing으로 남긴다", async () => {
    const { store } = memoryStore();
    const failures: string[] = [];
    const gmail = {
      ...fakeGmail([ONE_MONTH], undefined, undefined, () =>
        Promise.reject(new GmailDeadlineError()),
      ),
    };
    await expect(
      importRecent({
        gmail,
        store: { ...store, recordFailure: (kind) => Promise.resolve(void failures.push(kind)) },
        connectionId: "c1",
        myAddress: ME,
        now: NOW,
      }),
    ).resolves.toBe("importing");
    expect(failures).toEqual([]);
  });

  it("TC-S42 Gmail 요청에는 응답 제한 시간이 붙는다", async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    const api = createGmailApi("token", {
      fetch: (_url, init) => {
        signals.push(init?.signal);
        return Promise.resolve(new Response(JSON.stringify({ historyId: "h-1" })));
      },
    });
    await api.getHistoryId();
    expect(signals[0]).toBeInstanceOf(AbortSignal);
  });

  it("TC-F15 권한 오류는 다시 시도하지 않고, 한도 초과가 계속되면 실패한다", async () => {
    const forbidden = createGmailApi("token", {
      fetch: () =>
        Promise.resolve(
          new Response(JSON.stringify({ error: { errors: [{ reason: "forbidden" }] } }), {
            status: 403,
          }),
        ),
      sleep: () => Promise.reject(new Error("기다리면 안 됨")),
    });
    await expect(forbidden.getHistoryId()).rejects.toMatchObject({ status: 403 });

    const waits: number[] = [];
    const limited = createGmailApi("token", {
      fetch: () => Promise.resolve(rateLimited()),
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    });
    await expect(limited.getHistoryId()).rejects.toMatchObject({ status: 403 });
    expect(waits).toEqual([1000, 2000, 4000, 8000, 16000, 32000, 64000]);
  });

  it("TC-S42 마감 시각이 지나면 저장한 페이지에서 멈추고 importing으로 남는다", async () => {
    const { store, data, checkpoint } = memoryStore();
    const page = (pageToken?: string) =>
      Promise.resolve(
        pageToken === "page-2"
          ? { messageIds: ["g2"] }
          : { messageIds: ["g1"], nextPageToken: "page-2" },
      );
    const input = {
      gmail: fakeGmail([ONE_MONTH, TWO_MONTHS], undefined, undefined, page),
      store,
      connectionId: "c1",
      myAddress: ME,
      now: NOW,
    };

    await expect(importRecent({ ...input, deadline: 0 })).resolves.toBe("importing");
    expect(checkpoint()?.pageToken).toBe("page-2");
    expect(data().messages.map((message) => message.externalId)).toEqual(["g1"]);

    // 마감이 없으면 남은 페이지를 이어서 끝낸다.
    await expect(importRecent(input)).resolves.toBe("done");
    expect(
      data()
        .messages.map((message) => message.externalId)
        .sort(),
    ).toEqual(["g1", "g2"]);
  });

  it("TC-S42 Gmail API는 한 번에 한 페이지와 재개 토큰만 읽는다", async () => {
    const pageRequests: { pageToken: string | null; maxResults: string | null }[] = [];
    const api = createGmailApi("token", {
      fetch: (url) => {
        const requestUrl =
          typeof url === "string" ? url : url instanceof Request ? url.url : url.href;
        const params = new URL(requestUrl).searchParams;
        pageRequests.push({
          pageToken: params.get("pageToken"),
          maxResults: params.get("maxResults"),
        });
        return Promise.resolve(
          new Response(
            JSON.stringify(
              pageRequests.length === 1
                ? { messages: [{ id: "g1" }], nextPageToken: "page-2" }
                : { messages: [{ id: "g2" }] },
            ),
          ),
        );
      },
    });

    await expect(api.listMessagePage("after:123")).resolves.toEqual({
      messageIds: ["g1"],
      nextPageToken: "page-2",
    });
    await expect(api.listMessagePage("after:123", "page-2")).resolves.toEqual({
      messageIds: ["g2"],
    });
    expect(pageRequests).toEqual([
      { pageToken: null, maxResults: String(PAGE_SIZE) },
      { pageToken: "page-2", maxResults: String(PAGE_SIZE) },
    ]);
  });
});
