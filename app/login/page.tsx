import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { LoginView } from "./LoginView";

// 이미 로그인했으면 로그인 화면 대신 첫 화면으로 보낸다(TC-S90).
// 받은편지함의 단지 아이콘(`?home`)으로 들어오면 로그인했어도 이 화면을 보여 준다(TC-S91).
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { home } = await searchParams;
  const session = await auth.api.getSession({ headers: await headers() });
  if (home === undefined && session) redirect("/start");
  return <LoginView signedIn={Boolean(session)} />;
}
