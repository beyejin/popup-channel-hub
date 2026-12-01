import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { listConnections } from "@/lib/db/connections";
import { landingPath } from "./landing";

// 로그인 직후와 사이트에 다시 들어올 때 거치는 곳. 연결한 채널이 있으면 받은편지함으로 바로 보낸다(TC-S90).
export default async function StartPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  let count = 0;
  try {
    count = (await listConnections(session.user.id)).length;
  } catch {
    // 연결을 읽지 못하면 계정 연동 화면에서 상태와 오류를 보여 준다.
  }
  redirect(landingPath(count));
}
