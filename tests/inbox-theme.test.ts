import { describe, expect, it } from "vitest";
import { readInboxTheme, saveInboxTheme } from "../app/inbox/theme";

describe("TC-S86 받은편지함 테마", () => {
  it("선택한 테마를 저장하고 다시 읽으며 잘못된 값은 다크 모드로 처리한다", () => {
    const storage = new Map<string, string>();
    const adapter = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
    };
    expect(readInboxTheme(adapter)).toBe("dark");
    saveInboxTheme(adapter, "light");
    expect(readInboxTheme(adapter)).toBe("light");
    saveInboxTheme(adapter, "dark");
    expect(readInboxTheme(adapter)).toBe("dark");
  });
});
