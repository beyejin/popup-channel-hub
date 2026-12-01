import { redirect } from "next/navigation";

// 첫 화면은 로그인이다. 로그인한 사용자는 연결 여부에 따라 받은편지함이나 계정 연동으로 간다(TC-S90).
// 기존 업로드·요약 데모는 /demo로 옮겼다.
export default function RootPage() {
  redirect("/start");
}
