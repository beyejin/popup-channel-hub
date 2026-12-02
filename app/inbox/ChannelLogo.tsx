import { DanjiIcon } from "./DanjiIcon";
import type { SourceChannel } from "@/lib/messages";

// 모든 화면에서 단지 모양의 채널 아이콘을 함께 쓴다.
export function ChannelLogo({
  channel,
  size,
  className = "channel-logo",
}: {
  channel: SourceChannel;
  size: number;
  className?: string;
}) {
  return <DanjiIcon className={className} kind={channel} size={size} />;
}
