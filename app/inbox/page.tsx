import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { listConnections } from "@/lib/db/connections";
import { readContacts } from "@/lib/db/contacts";
import { readMessageStore } from "@/lib/db/read-messages";
import { readRoomAssignments } from "@/lib/db/rooms";
import type { Contact, RoomAssignment } from "@/lib/conversations";
import { truncateBodies, type MessageStore } from "@/lib/messages";
import { InboxView } from "./InboxView";
import type { GmailConnectionState } from "./gmail";

/** 처음 보내는 메일 본문 길이. 목록 미리보기와 접힌 메일 한 줄에 충분하다 */
const INITIAL_BODY_CHARS = 600;

export default async function InboxPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");

  let initialData: {
    store: MessageStore;
    contacts: Contact[];
    roomAssignments: RoomAssignment[];
  } = {
    store: { identities: [], conversations: [], messages: [] },
    contacts: [],
    roomAssignments: [],
  };
  let initialLoadError: string | undefined;
  let gmail: GmailConnectionState | undefined;
  try {
    const [saved, contacts, connections, roomAssignments] = await Promise.all([
      readMessageStore(session.user.id, pool),
      readContacts(session.user.id),
      listConnections(session.user.id),
      readRoomAssignments(session.user.id),
    ]);
    // 화면 상태에 필요한 값만 넘긴다. 계정 주소 등은 넘기지 않는다.
    const found = connections.find((connection) => connection.channel === "gmail");
    gmail = found && {
      id: found.id,
      status: found.status,
      importFailureKind: found.importFailureKind,
      lastSyncedAt: found.lastSyncedAt,
    };
    initialData = {
      contacts,
      roomAssignments,
      store: {
        identities: saved.identities.filter((identity) => identity.channel === "gmail"),
        conversations: saved.conversations.filter(
          (conversation) => conversation.channel === "gmail",
        ),
        // 본문은 앞부분만 보내고 전체는 대화를 열 때 받는다. 화면 데이터가 커서 첫 화면이 느려지기 때문이다.
        messages: truncateBodies(
          saved.messages.filter((message) => message.channel === "gmail"),
          INITIAL_BODY_CHARS,
        ),
      },
    };
  } catch {
    initialLoadError = "저장된 대화를 불러오지 못했습니다.";
  }
  return (
    <InboxView
      initialData={initialData}
      initialLoadError={initialLoadError}
      initialGmail={gmail}
      sessionUserId={session.user.id}
      persistContactChanges
    />
  );
}
