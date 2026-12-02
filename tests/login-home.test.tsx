import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LoginView } from "../app/login/LoginView";

vi.mock("@/lib/auth/client", () => ({ authClient: {} }));

describe("TC-S91 로그인 상태의 첫 화면", () => {
  it("로그인 상태에 따라 받은편지함 이동 또는 로그인 버튼을 보여 준다", () => {
    const signedIn = renderToStaticMarkup(<LoginView signedIn />);
    expect(signedIn).toContain('href="/start"');
    expect(signedIn).toContain("받은편지함으로 이동");
    expect(signedIn).not.toContain("Google로 계속하기");
    expect(renderToStaticMarkup(<LoginView />)).toContain("Google로 계속하기");
  });
});
