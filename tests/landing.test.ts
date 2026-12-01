import { describe, expect, it } from "vitest";
import { landingPath } from "../app/start/landing";

describe("TC-S90 로그인 뒤 첫 화면", () => {
  it("연결한 채널이 하나라도 있으면 받은편지함으로 간다", () => {
    expect(landingPath(1)).toBe("/inbox");
    expect(landingPath(3)).toBe("/inbox");
  });

  it("연결한 채널이 없으면 계정 연동 화면으로 간다", () => {
    expect(landingPath(0)).toBe("/connections");
  });
});
