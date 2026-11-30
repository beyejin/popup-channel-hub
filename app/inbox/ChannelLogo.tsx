import Image from "next/image";
import type { SourceChannel } from "@/lib/messages";

// 채널의 실제 앱 로고. 이미지는 public/channel-icons에 있다.
export function ChannelLogo({
  channel,
  size,
  className = "channel-logo",
}: {
  channel: SourceChannel;
  size: number;
  className?: string;
}) {
  return (
    <Image
      className={className}
      src={`/channel-icons/${channel}.jpg`}
      alt=""
      width={size}
      height={size}
    />
  );
}
