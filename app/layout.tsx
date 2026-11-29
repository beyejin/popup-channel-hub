import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import type { ReactNode } from "react";
import { Do_Hyeon } from "next/font/google";
import { AppTheme } from "./_components/AppTheme";

// 제목용 글꼴. 테마의 --font-family-heading이 이 변수를 쓴다.
const doHyeon = Do_Hyeon({ weight: "400", subsets: ["latin"], variable: "--font-do-hyeon" });

export const metadata = {
  title: "팝업 채널 허브",
  description: "상대별로 흩어진 대화를 묶고 답장 전 맥락을 보여 주는 데모",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko" className={doHyeon.variable}>
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body>
        <AppTheme>{children}</AppTheme>
      </body>
    </html>
  );
}
