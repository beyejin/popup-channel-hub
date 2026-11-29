import { redirect } from "next/navigation";

// 첫 화면은 로그인이다. 기존 업로드·요약 데모는 /demo로 옮겼다.
export default function RootPage() {
  redirect("/login");
}
