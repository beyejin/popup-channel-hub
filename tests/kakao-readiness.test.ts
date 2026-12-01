import { describe, expect, it } from "vitest";
import {
  KAKAO_SETUP_STEPS,
  isMacUserAgent,
  kakaoOriginNote,
  kakaoReadiness,
} from "../app/connections/kakao-readiness";

describe("TC-S44 카카오톡 연동 창의 설치·준비 상태", () => {
  it("보조 프로그램이 실행 중인 Mac이면 두 항목이 준비됨이고, 실행·권한은 읽기 전까지 확인하지 않는다", () => {
    const items = kakaoReadiness({ bridgeInstalled: true, isMac: true });
    expect(items.map((item) => [item.id, item.status])).toEqual([
      ["extension", "ready"],
      ["mac", "ready"],
      ["running", "unchecked"],
      ["accessibility", "unchecked"],
    ]);
  });

  it("보조 프로그램에 연결하지 못하면 설치 필요, Mac이 아니면 지원하지 않음으로 표시한다", () => {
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

  it("이 창에서 읽어 본 결과가 있으면 실행·권한 항목에 반영한다", () => {
    const status = (lastRead: "done" | "not_running" | "no_permission") =>
      kakaoReadiness({ bridgeInstalled: true, isMac: true, lastRead }).map((item) => item.status);
    expect(status("done")).toEqual(["ready", "ready", "ready", "ready"]);
    expect(status("not_running")).toEqual(["ready", "ready", "missing", "unchecked"]);
    expect(status("no_permission")).toEqual(["ready", "ready", "ready", "missing"]);
  });

  it("Mac 여부는 사용자 에이전트로만 판단한다", () => {
    expect(isMacUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130")).toBe(true);
    expect(isMacUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130")).toBe(false);
    expect(isMacUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe(false);
  });

  it("보조 프로그램은 localhost:3000(http·https)만 허용하므로 다른 출처에서는 --origin 옵션을 안내한다", () => {
    expect(kakaoOriginNote("http://localhost:3000")).toBeUndefined();
    expect(kakaoOriginNote("https://localhost:3000")).toBeUndefined();
    expect(kakaoOriginNote("http://localhost:3001")).toContain("--origin");
    const note = kakaoOriginNote("https://popup-channel-hub.vercel.app");
    expect(note).toContain("https://popup-channel-hub.vercel.app");
    expect(note).toContain("--origin");
  });

  it("설치 절차는 install.sh 한 번과 손쉬운 사용 허용, 시험 후 권한 철회를 담는다", () => {
    expect(KAKAO_SETUP_STEPS).toHaveLength(2);
    expect(KAKAO_SETUP_STEPS[0]).toContain("install.sh");
    expect(KAKAO_SETUP_STEPS[0]).toContain("확장은 필요 없습니다");
    expect(KAKAO_SETUP_STEPS[1]).toContain("손쉬운 사용");
    expect(KAKAO_SETUP_STEPS[1]).toContain("철회");
  });
});
