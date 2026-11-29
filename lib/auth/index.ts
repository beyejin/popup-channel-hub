import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { pool } from "../db";

const NO_TOKENS = { accessToken: null, refreshToken: null, idToken: null };

// Google 로그인(ADR 0011). 로그인 때는 기본 범위(openid, email, profile)만 요청한다.
// Gmail 읽기 권한은 채널 연결에서 따로 요청한다(ADR 0004).
export const auth = betterAuth({
  database: pool,
  user: { modelName: "users" },
  session: { modelName: "sessions" },
  account: { modelName: "accounts" },
  verification: { modelName: "verifications" },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    },
  },
  // 로그인에는 Google 토큰이 필요 없다. 같은 Google 프로젝트에서 전에 허용한 Gmail 권한이
  // 토큰에 섞여 오므로 저장하지 않는다. Gmail 토큰은 채널 연결에서 따로 받는다(ADR 0004).
  databaseHooks: {
    account: {
      create: { before: (account) => Promise.resolve({ data: { ...account, ...NO_TOKENS } }) },
      update: { before: (account) => Promise.resolve({ data: { ...account, ...NO_TOKENS } }) },
    },
  },
  plugins: [nextCookies()],
});
