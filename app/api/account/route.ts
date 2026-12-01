import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { deleteAccount } from "../../../lib/auth/delete-account";
import { revokeToken } from "@/lib/connections/gmail/oauth";
import { createSlackApi } from "@/lib/connections/slack";
import { deleteUserAccount } from "@/lib/db/account";
import { refreshTokensFor } from "@/lib/db/connections";
import { getSlackForUser } from "@/lib/db/slack";

const CONFIRMATION = "탈퇴";

/** 계정 탈퇴(TC-S77). 확인 문구를 받아 채널 토큰 취소를 시도하고 사용자의 모든 데이터와 세션을 지운다. */
export async function DELETE(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session === null) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const userId = session.user.id;

  const body: unknown = await request.json().catch(() => null);
  const confirm =
    body !== null && typeof body === "object" ? (body as { confirm?: unknown }).confirm : undefined;
  if (confirm !== CONFIRMATION) {
    return NextResponse.json(
      { error: "확인 문구가 필요합니다", code: "INVALID_REQUEST" },
      { status: 400 },
    );
  }

  try {
    await deleteAccount({
      revokers: [
        async () => {
          const tokens = await refreshTokensFor(userId, "gmail");
          await Promise.all(tokens.map((token) => revokeToken(token)));
        },
        async () => {
          const slack = await getSlackForUser(userId);
          if (slack) await createSlackApi(slack.token)("auth.revoke", {});
        },
      ],
      deleteData: () => deleteUserAccount(userId),
    });
  } catch {
    return NextResponse.json({ error: "계정을 삭제하지 못했습니다" }, { status: 500 });
  }
  return new NextResponse(null, { status: 204 });
}
