"use client";

import { useState } from "react";
import { foldNames } from "@/lib/conversations";

const VISIBLE_LIMIT = 5;

// 그룹 DM·채널 헤더의 참여자 목록. 구성원을 모르는 방은 보이는 발신자만이라고 안내한다.
// 대화방이 바뀌면 부모가 key를 바꿔 접힘 상태를 되돌린다.
export function RoomParticipants({ names, isComplete }: { names: string[]; isComplete: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const { shown, hiddenCount } = foldNames(names, VISIBLE_LIMIT, expanded);
  return (
    <div className="room-participants" aria-label="참여자">
      <p>
        {isComplete ? "참여자 " : "대화에 보이는 사람 "}
        {shown.join(", ")}
        {hiddenCount > 0 && (
          <>
            {" "}
            <button
              type="button"
              onClick={() => {
                setExpanded(true);
              }}
            >
              외 {hiddenCount}명
            </button>
          </>
        )}
        {expanded && names.length > VISIBLE_LIMIT && (
          <>
            {" "}
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
              }}
            >
              접기
            </button>
          </>
        )}
      </p>
      {!isComplete && <p className="room-participants-note">전체 구성원이 아닐 수 있어요.</p>}
    </div>
  );
}
