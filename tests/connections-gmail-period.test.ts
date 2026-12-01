import { describe, expect, it } from "vitest";
import {
  findGmailConnection,
  gmailAttention,
  importNotice,
  periodChoices,
  periodLabel,
  periodSaveResult,
} from "../app/connections/gmail-connection";

const list = (item: Record<string, unknown>) => ({
  connections: [{ id: "c1", channel: "gmail", account: "a@example.com", ...item }],
});

describe("TC-S52 Gmail 연결 화면의 가져오기 기간", () => {
  it("가져오기가 끝난 연결(done)도 연결된 Gmail로 읽고 기간을 보여 준다", () => {
    const connection = findGmailConnection(list({ status: "done", importPeriodMonths: 6 }));
    expect(connection).toMatchObject({ id: "c1", status: "done", periodMonths: 6 });
  });

  it("기간 값이 없으면 기본 3개월, Gmail이 없으면 undefined다", () => {
    expect(findGmailConnection(list({ status: "connected" }))?.periodMonths).toBe(3);
    expect(findGmailConnection({ connections: [{ id: "s1", channel: "slack" }] })).toBeUndefined();
    expect(() => findGmailConnection({})).toThrow();
  });

  it("선택 목록은 저장된 값이 목록에 없어도 포함해 정렬한다", () => {
    expect(periodChoices(6)).toEqual([1, 3, 6, 12, 24, 36, 60, 120]);
    expect(periodChoices(18)).toContain(18);
    expect(periodChoices(18)).toEqual([...periodChoices(18)].sort((a, b) => a - b));
    expect(periodLabel(3)).toBe("3개월");
    expect(periodLabel(24)).toBe("2년");
  });

  it("가져오는 중·실패·재인증 필요 상태를 안내한다", () => {
    const base = { id: "c1", periodMonths: 3 };
    expect(importNotice({ ...base, status: "importing" })).toContain("가져오는 중");
    expect(importNotice({ ...base, status: "failed", failureKind: "retryable" })).toContain(
      "자동으로",
    );
    expect(importNotice({ ...base, status: "failed", failureKind: "retry_exhausted" })).toContain(
      "다시 시도",
    );
    expect(importNotice({ ...base, status: "failed", failureKind: "reauth_required" })).toContain(
      "다시 연결",
    );
    expect(importNotice({ ...base, status: "done" })).toBeUndefined();
  });

  it("기간 변경 응답을 화면 문구로 바꾼다", () => {
    expect(periodSaveResult(200, undefined)).toMatchObject({ ok: true });
    expect(periodSaveResult(409, "IMPORT_IN_PROGRESS").message).toContain("가져오는 중");
    expect(periodSaveResult(409, "REAUTH_REQUIRED").message).toContain("다시 연결");
    expect(periodSaveResult(500, undefined)).toMatchObject({ ok: false });
  });
});

describe("TC-S82 연결 화면의 Gmail 가져오기 실패 표시", () => {
  const base = { id: "c1", periodMonths: 3 };

  it("자동 재시도를 모두 쓴 연결은 다시 시도가 필요하다고 표시한다", () => {
    expect(gmailAttention({ ...base, status: "failed", failureKind: "retry_exhausted" })).toBe(
      "retry",
    );
  });

  it("권한이 만료된 연결은 다시 연결이 필요하다고 표시한다", () => {
    expect(gmailAttention({ ...base, status: "failed", failureKind: "reauth_required" })).toBe(
      "reauth",
    );
  });

  it("자동 재시도 중이거나 정상인 연결은 연결됨으로 둔다", () => {
    expect(gmailAttention({ ...base, status: "failed", failureKind: "retryable" })).toBeUndefined();
    expect(gmailAttention({ ...base, status: "importing" })).toBeUndefined();
    expect(gmailAttention({ ...base, status: "done" })).toBeUndefined();
  });
});
