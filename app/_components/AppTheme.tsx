"use client";

import type { ReactNode } from "react";
import { Theme } from "@astryxdesign/core";
import { defineTheme } from "@astryxdesign/core/theme";

// 앱 전체 브랜드: 선명한 파랑 하나, 제목은 도현체, 본문은 Pretendard.
// 글꼴 파일은 app/layout.tsx의 <head>에서 불러온다.
const appTheme = defineTheme({
  name: "popup-channel-hub",
  color: { accent: "#2356F6", neutralStyle: "neutral" },
  typography: {
    heading: {
      family: "var(--font-do-hyeon)",
      fallbacks: "Pretendard Variable, sans-serif",
      // 도현체는 굵기가 하나뿐이라 가짜 굵게를 막는다.
      weight: "normal",
    },
    body: {
      family: "Pretendard Variable",
      fallbacks: "-apple-system, BlinkMacSystemFont, sans-serif",
    },
  },
  // 강조색이 배경까지 물들이지 않게 바탕은 흰색·연회색으로 고정한다. 카드 모서리는 12px.
  tokens: {
    "--color-background-body": ["#F4F4F5", "#111112"],
    "--color-background-surface": ["#FFFFFF", "#1F1F22"],
    "--color-background-card": ["#FFFFFF", "#1F1F22"],
    "--radius-container": "12px",
  },
});

export function AppTheme({ children }: { children: ReactNode }) {
  return (
    <Theme theme={appTheme} mode="light">
      {children}
    </Theme>
  );
}
