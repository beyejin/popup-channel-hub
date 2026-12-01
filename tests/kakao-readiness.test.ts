import { describe, expect, it } from "vitest";
import {
  KAKAO_SETUP_STEPS,
  isMacUserAgent,
  kakaoOriginNote,
  kakaoReadiness,
} from "../app/connections/kakao-readiness";

describe("TC-S44 카카오톡 연동 창의 설치·준비 상태", () => {
  it("확장이 설치된 Mac이면 두 항목이 준비됨이고, 실행·권한은 읽기 전까지 확인하지 않는다", () => {
    const items = kakaoReadiness({ bridgeInstalled: true, isMac: true });
    expect(items.map((item) => [item.id, item.status])).toEqual([
      ["extension", "ready"],
      ["mac", "ready"],
      ["running", "unchecked"],
      ["accessibility", "unchecked"],
    ]);
  });

  it("확장이 없으면 설치 필요, Mac이 아니면 지원하지 않음으로 표시한다", () => {
    const items = kakaoReadiness({ bridgeInstalled: false, isMac: false });
    expect(items.find((item) => item.id === "extension")?.status).toBe("missing");
    expect(items.find((item) => item.id === "mac")?.status).toBe("missing");
  });

  it("서버 렌더처럼 브라우저 값을 모르면 모든 항목을 확인 전으로 둔다", () => {
    const items = kakaoReadiness({ bridgeInstalled: undefined, isMac: undefined });
    expect(items.every((item) => item.status === "unchecked")).toBe(true);
  });

  it("실행·권한 항목은 읽기를 시작하지 않고 받은편지함에서 확인한다고 알린다", () => {
    const items = kakaoReadiness({ bridgeInstalled: true, isMac: true });
    for (const id of ["running", "accessibility"]) {
      expect(items.find((item) => item.id === id)?.text).toContain("받은편지함");
    }
  });

  it("Mac 여부는 사용자 에이전트로만 판단한다", () => {
    expect(isMacUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130")).toBe(true);
    expect(isMacUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130")).toBe(false);
    expect(isMacUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe(false);
  });

  it("확장은 localhost:3000(http·https)만 허용하므로 다른 출처에서는 manifest 수정을 안내한다", () => {
    expect(kakaoOriginNote("http://localhost:3000")).toBeUndefined();
    expect(kakaoOriginNote("https://localhost:3000")).toBeUndefined();
    expect(kakaoOriginNote("http://localhost:3001")).toContain("manifest.json");
    const note = kakaoOriginNote("https://popup-channel-hub.vercel.app");
    expect(note).toContain("https://popup-channel-hub.vercel.app");
    expect(note).toContain("manifest.json");
  });

  it("설치 절차는 README의 세 단계와 시험 후 권한 철회를 담는다", () => {
    expect(KAKAO_SETUP_STEPS).toHaveLength(3);
    expect(KAKAO_SETUP_STEPS[1]).toContain("install.sh");
    expect(KAKAO_SETUP_STEPS[2]).toContain("손쉬운 사용");
    expect(KAKAO_SETUP_STEPS[2]).toContain("철회");
  });
});
