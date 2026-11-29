import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptToken, encryptToken } from "../lib/db/tokens";

const KEY = randomBytes(32).toString("base64");
const OTHER_KEY = randomBytes(32).toString("base64");
const TOKEN = "1//fake-refresh-token";

describe("채널 토큰 암호화", () => {
  it("TC-S38 암호화한 토큰을 같은 키로 되돌린다", () => {
    const stored = encryptToken(TOKEN, KEY);

    expect(stored).not.toContain(TOKEN);
    expect(encryptToken(TOKEN, KEY)).not.toBe(stored);
    expect(decryptToken(stored, KEY)).toBe(TOKEN);
  });

  it("TC-F13 다른 키, 바뀐 값, 잘못된 키 길이는 실패한다", () => {
    const stored = encryptToken(TOKEN, KEY);
    const tampered = stored.slice(0, -2) + (stored.endsWith("AA") ? "BB" : "AA");

    expect(() => decryptToken(stored, OTHER_KEY)).toThrow();
    expect(() => decryptToken(tampered, KEY)).toThrow();
    expect(() => decryptToken("plain-token", KEY)).toThrow();
    expect(() => encryptToken(TOKEN, "c2hvcnQ=")).toThrow();
  });
});
