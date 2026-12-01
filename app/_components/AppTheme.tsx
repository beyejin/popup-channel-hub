"use client";

import type { ReactNode } from "react";
import { Theme } from "@astryxdesign/core";
import { defineTheme } from "@astryxdesign/core/theme";

const appTheme = defineTheme({
  name: "popup-channel-hub",
  color: { accent: "#3B6582", neutralStyle: "neutral" },
  typography: {
    heading: {
      family: "-apple-system",
      fallbacks: "BlinkMacSystemFont, Apple SD Gothic Neo, sans-serif",
      weight: "semibold",
    },
    body: {
      family: "-apple-system",
      fallbacks: "BlinkMacSystemFont, Apple SD Gothic Neo, sans-serif",
    },
  },
  // 계정 연동 화면과 같은 어두운 표면을 공통 컴포넌트에도 사용한다.
  tokens: {
    "--color-background-body": ["#F4F4F5", "#121A20"],
    "--color-background-surface": ["#FFFFFF", "#202A30"],
    "--color-background-card": ["#FFFFFF", "#202A30"],
    "--radius-container": "12px",
  },
});

export function AppTheme({ children }: { children: ReactNode }) {
  return (
    <Theme theme={appTheme} mode="dark">
      {children}
    </Theme>
  );
}
