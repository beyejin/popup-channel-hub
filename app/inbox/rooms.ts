// 대화방을 상대 안에 넣고 빼는 화면 상태(TC-S25·S30, PRD 6-3).
// 슬랙·저장된 방은 서버에 저장하고, 카카오톡 방은 읽은 내용을 서버로 보내지 않으므로 이 브라우저에만 둔다.
import { useMemo, useState, useSyncExternalStore } from "react";
import { assignRoom, unassignRoom, type RoomAssignment } from "@/lib/conversations";

const KAKAO_LINKS_KEY = "popup-kakao-room-links";
const KAKAO_LINKS_EVENT = "popup-kakao-room-links-changed";
const isKakaoRoom = (roomId: string) => roomId.startsWith("kakao:");

export interface RoomRef {
  id: string;
  title: string;
  kind: "group" | "channel";
}

function parseKakaoLinks(raw: string): RoomAssignment[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item: unknown): RoomAssignment[] => {
      if (typeof item !== "object" || item === null) return [];
      const { roomId, contactId } = item as Record<string, unknown>;
      return typeof roomId === "string" && typeof contactId === "string" && isKakaoRoom(roomId)
        ? [{ roomId, contactId }]
        : [];
    });
  } catch {
    return [];
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(KAKAO_LINKS_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(KAKAO_LINKS_EVENT, onChange);
  };
}

const readRawKakaoLinks = () => localStorage.getItem(KAKAO_LINKS_KEY) ?? "[]";
const serverRawKakaoLinks = () => "[]";

function saveKakaoLinks(assignments: RoomAssignment[]) {
  try {
    localStorage.setItem(KAKAO_LINKS_KEY, JSON.stringify(assignments));
    window.dispatchEvent(new Event(KAKAO_LINKS_EVENT));
  } catch {
    // 저장소를 쓸 수 없으면 이 화면에서만 유지하지 못한다.
  }
}

async function request(url: string, init: RequestInit): Promise<string | undefined> {
  try {
    const response = await fetch(url, init);
    if (response.ok) return undefined;
    const result = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
    return response.status === 409
      ? "이미 다른 상대 안에 있는 대화방입니다."
      : (result.error?.message ?? "대화방을 변경하지 못했습니다.");
  } catch {
    return "대화방을 변경하지 못했습니다. 다시 시도해 주세요.";
  }
}

/** `persist`가 false면(미리보기) 서버와 저장소를 쓰지 않고 화면 상태로만 둔다. */
export function useRoomAssignments(initial: RoomAssignment[], persist: boolean) {
  const [shown, setShown] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const rawKakao = useSyncExternalStore(subscribe, readRawKakaoLinks, serverRawKakaoLinks);
  const kakaoLinks = useMemo(() => (persist ? parseKakaoLinks(rawKakao) : []), [persist, rawKakao]);
  const assignments = [...shown, ...kakaoLinks];
  // 카카오톡 방은 서버로 보내지 않는다. 미리보기가 아닐 때만 이 브라우저에 남긴다.
  const keepsInBrowser = (roomId: string) => persist && isKakaoRoom(roomId);

  async function assign(room: RoomRef, contactId: string): Promise<boolean> {
    if (pending) return false;
    setError(undefined);
    if (keepsInBrowser(room.id)) {
      saveKakaoLinks(assignRoom(kakaoLinks, room.id, contactId));
      return true;
    }
    if (persist) {
      setPending(true);
      const failure = await request(`/api/contacts/${contactId}/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: room.id, title: room.title, kind: room.kind }),
      });
      setPending(false);
      if (failure) {
        setError(failure);
        return false;
      }
    }
    setShown((current) => assignRoom(current, room.id, contactId));
    return true;
  }

  async function remove(roomId: string, contactId: string): Promise<boolean> {
    if (pending) return false;
    setError(undefined);
    if (keepsInBrowser(roomId)) {
      saveKakaoLinks(unassignRoom(kakaoLinks, roomId));
      return true;
    }
    if (persist) {
      setPending(true);
      const failure = await request(
        `/api/contacts/${contactId}/rooms/${encodeURIComponent(roomId)}`,
        { method: "DELETE" },
      );
      setPending(false);
      if (failure) {
        setError(failure);
        return false;
      }
    }
    setShown((current) => unassignRoom(current, roomId));
    return true;
  }

  return { assignments, pending, error, assign, remove };
}
