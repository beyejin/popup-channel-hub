import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import type { ReactNode } from "react";
import { AppTheme } from "./_components/AppTheme";

export const metadata = {
  title: "팝업 채널 허브",
  description: "상대별로 흩어진 대화를 묶고 답장 전 맥락을 보여 주는 데모",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <AppTheme>{children}</AppTheme>
      </body>
    </html>
  );
}
