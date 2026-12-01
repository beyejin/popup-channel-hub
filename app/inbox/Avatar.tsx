"use client";

import { useState, type ReactNode } from "react";
import { avatarInitial, safeAvatarUrl } from "./avatar-url";

// 프로필 사진이 있으면 보이고, 없거나 불러오지 못하면 이름 첫 글자를 보인다.
// 사진 서버에 우리 화면 주소를 넘기지 않도록 referrer를 보내지 않는다.
export function Avatar({
  name,
  url,
  className,
  children,
}: {
  name: string;
  url?: string | (string | undefined)[];
  className: string;
  children?: ReactNode;
}) {
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const urls = Array.isArray(url) ? url : [url];
  const src = urls
    .map(safeAvatarUrl)
    .find((candidate) => candidate && !failedUrls.includes(candidate));
  return (
    <span className={className} aria-hidden="true">
      {src !== undefined ? (
        // eslint-disable-next-line @next/next/no-img-element -- 외부 프로필 사진은 최적화 대상이 아니다
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => {
            setFailedUrls((previous) => [...previous, src]);
          }}
        />
      ) : (
        avatarInitial(name)
      )}
      {children}
    </span>
  );
}
