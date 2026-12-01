import { describe, expect, it, vi } from "vitest";
import {
  gmailConnectionFrom,
  gmailStatusLine,
  isGmailWaiting,
  requestGmailRetry,
} from "../app/inbox/gmail";

const base = { id: "c1", importFailureKind: null, lastSyncedAt: "2026-12-01T00:00:00Z" } as const;

describe("받은편지함 Gmail 가져오기 상태", () => {
  it("TC-S59 연결이 없거나 다 가져온 상태면 줄을 보여 주지 않고, 가져오는 중이면 알려 준다", () => {
    expect(gmailStatusLine(undefined)).toBeUndefined();
    expect(gmailStatusLine({ ...base, status: "done" })).toBeUndefined();
    expect(gmailStatusLine({ ...base, status: "importing" })?.text).toContain("가져오는 중");
    expect(gmailStatusLine({ ...base, status: "connected", lastSyncedAt: null })?.text).toContain(
      "곧 시작",
    );
    expect(gmailStatusLine({ ...base, status: "done" }, true)).toMatchObject({
      action: "reload",
    });
    expect(isGmailWaiting({ ...base, status: "importing" })).toBe(true);
    expect(isGmailWaiting({ ...base, status: "done" })).toBe(false);
  });

  it("TC-F22 재인증이 필요하면 계정 연동으로, 자동 재시도를 다 쓰면 다시 시도로 안내한다", () => {
    expect(
      gmailStatusLine({ ...base, status: "failed", importFailureKind: "reauth_required" }),
    ).toMatchObject({ action: "reconnect" });
    expect(
      gmailStatusLine({ ...base, status: "failed", importFailureKind: "retry_exhausted" }),
    ).toMatchObject({ action: "retry" });
    const retryable = { ...base, status: "failed", importFailureKind: "retryable" } as const;
    expect(gmailStatusLine(retryable)?.action).toBeUndefined();
    expect(isGmailWaiting(retryable)).toBe(true);
  });

  it("TC-S59 연결 목록 응답에서 Gmail 연결만 고르고 토큰 같은 다른 값은 버린다", () => {
    expect(
      gmailConnectionFrom({
        connections: [
          { id: "s1", channel: "slack", status: "connected" },
          {
            id: "g1",
            channel: "gmail",
            status: "failed",
            importFailureKind: "reauth_required",
            lastSyncedAt: null,
            account: "test@example.com",
          },
        ],
      }),
    ).toEqual({
      id: "g1",
      status: "failed",
      importFailureKind: "reauth_required",
      lastSyncedAt: null,
    });
    expect(gmailConnectionFrom({ connections: [] })).toBeUndefined();
    expect(gmailConnectionFrom(null)).toBeUndefined();
  });

  it("TC-S54 수동 재시도 예약 성공과 권한 만료를 구분한다", async () => {
    const request = vi.fn<typeof fetch>();
    request.mockResolvedValueOnce(new Response(null, { status: 202 }));
    expect(await requestGmailRetry("c1", request)).toEqual({ ok: true });
    expect(request).toHaveBeenCalledWith("/api/connections/gmail", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ connectionId: "c1" }),
    });
    request.mockResolvedValueOnce(Response.json({ code: "REAUTH_REQUIRED" }, { status: 409 }));
    expect(await requestGmailRetry("c1", request)).toMatchObject({
      ok: false,
      reauthRequired: true,
    });
  });

  it("TC-S54 재시도 실패와 네트워크 오류를 표시할 수 있다", async () => {
    const request = vi.fn<typeof fetch>();
    request.mockResolvedValueOnce(Response.json({ code: "NOT_FAILED" }, { status: 409 }));
    const changed = await requestGmailRetry("c1", request);
    expect(changed.ok).toBe(false);
    if (!changed.ok) expect(changed.message).toContain("새로고침");
    request.mockRejectedValueOnce(new TypeError("network"));
    const offline = await requestGmailRetry("c1", request);
    expect(offline.ok).toBe(false);
    if (!offline.ok) expect(offline.message).toContain("네트워크");
  });
});
