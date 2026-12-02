import { useId } from "react";
import type { SourceChannel } from "@/lib/messages";
import iconSheet from "./danji-icons.png";

const iconRows = { brand: 58, inbox: 375, gmail: 810, slack: 1138, kakao: 1471, instagram: 1806 };

// 시안 원본을 SVG 창으로 잘라 보여 주어 색상과 글자 모양을 그대로 유지한다.
export function DanjiIcon({
  kind,
  size,
  className,
  label,
}: {
  kind: SourceChannel | "brand" | "inbox";
  size: number;
  className?: string;
  label?: string;
}) {
  const clipId = useId();
  const jarPath =
    "M87 20H203C225 20 225 48 202 52C243 75 270 110 270 153C270 217 223 260 155 260H135C67 260 21 217 21 153C21 110 48 75 88 52C65 48 65 20 87 20Z";

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 290 290"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ flexShrink: 0, verticalAlign: "middle" }}
    >
      <defs>
        <clipPath id={clipId}>
          {kind === "inbox" ? (
            <rect x="1" y="4" width="288" height="290" rx="76" />
          ) : (
            <path
              d={
                kind === "brand"
                  ? "M88 23H204C227 23 227 51 202 57C241 77 262 111 262 151C262 206 218 247 155 247H115C98 262 60 280 64 258L82 234C48 216 26 185 26 151C26 111 48 78 90 57C64 51 64 23 88 23Z"
                  : jarPath
              }
            />
          )}
        </clipPath>
      </defs>
      <image
        href={iconSheet.src}
        x="-218"
        y={-iconRows[kind]}
        width="725"
        height="2169"
        clipPath={`url(#${clipId})`}
      />
    </svg>
  );
}
