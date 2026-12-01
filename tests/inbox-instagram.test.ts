import { afterEach, describe, expect, it, vi } from "vitest";
import {
  instagramFailureReasonOf,
  instagramStatusText,
  isInstagramConnected,
} from "../app/inbox/instagram";

afterEach(() => vi.unstubAllGlobals());

describe("TC-F11 Instagram 연결 상태 조회", () => {
  it("미연결 응답만 미연결로 판단한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ connected: false }))
        .mockResolvedValueOnce(Response.json({ connected: true })),
    );
    expect(await isInstagramConnected()).toBe(false);
    expect(await isInstagramConnected()).toBe(true);
  });

  it("로그인 만료는 재연결, 서버 오류와 잘못된 응답은 재시도로 구분한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(Response.json({}))
      .mockRejectedValueOnce(new TypeError("network"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(isInstagramConnected().catch(instagramFailureReasonOf)).resolves.toBe("reconnect");
    await expect(isInstagramConnected().catch(instagramFailureReasonOf)).resolves.toBe("retry");
    await expect(isInstagramConnected().catch(instagramFailureReasonOf)).resolves.toBe("retry");
    await expect(isInstagramConnected().catch(instagramFailureReasonOf)).resolves.toBe("retry");
  });
});

describe("TC-S72 받은편지함의 Instagram 상태 문구", () => {
  it("TC-S72 연결하지 않았으면 문구가 없다", () => {
    expect(instagramStatusText({ status: "off" })).toBeUndefined();
  });

  it("TC-S72 불러온 대화 수와 최신 20개 한도, 저장하지 않는다는 안내를 보여 준다", () => {
    const text = instagramStatusText({
      status: "done",
      progress: { doneConversations: 3, totalConversations: 3 },
      truncated: false,
    });
    expect(text).toContain("최신 20개");
    expect(text).toContain("(3/3 대화)");
    expect(text).toContain("현재 화면에서만");
  });

  it("TC-S72 한도로 일부만 불러오면 다시 시도하도록 안내한다", () => {
    const text = instagramStatusText({
      status: "done",
      progress: { doneConversations: 1, totalConversations: 5 },
      truncated: true,
    });
    expect(text).toContain("일부 대화만");
    expect(text).toContain("(1/5 대화)");
  });
});

describe("TC-F11 받은편지함의 Instagram 실패 안내", () => {
  it("TC-F11 다시 연결해야 하는 실패와 다시 시도하면 되는 실패를 구분한다", () => {
    expect(instagramStatusText({ status: "failed", reason: "reconnect" })).toContain("다시 연결");
    expect(instagramStatusText({ status: "failed", reason: "retry" })).toContain("다시 시도");
  });

  it("TC-F11 응답을 받지 못한 네트워크 오류는 다시 시도로 본다", () => {
    expect(instagramFailureReasonOf(new TypeError("fetch failed"))).toBe("retry");
  });
});
