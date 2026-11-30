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
