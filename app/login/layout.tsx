import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

export const metadata = { title: "단지" };

// 이미 로그인했으면 로그인 화면 대신 첫 화면으로 보낸다(TC-S90).
export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect("/start");
  return children;
}
