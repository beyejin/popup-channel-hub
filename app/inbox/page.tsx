import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { readContacts } from "@/lib/db/contacts";
import { readMessageStore } from "@/lib/db/read-messages";
import type { Contact } from "@/lib/conversations";
import type { MessageStore } from "@/lib/messages";
import { InboxView } from "./InboxView";

export default async function InboxPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");

  let initialData: { store: MessageStore; contacts: Contact[] } = {
    store: { identities: [], conversations: [], messages: [] },
    contacts: [],
  };
  let initialLoadError: string | undefined;
  try {
    const [saved, contacts] = await Promise.all([
      readMessageStore(session.user.id, pool),
      readContacts(session.user.id),
    ]);
    initialData = {
      contacts,
      store: {
        identities: saved.identities.filter((identity) => identity.channel === "gmail"),
        conversations: saved.conversations.filter(
          (conversation) => conversation.channel === "gmail",
        ),
        messages: saved.messages.filter((message) => message.channel === "gmail"),
      },
    };
  } catch {
    initialLoadError = "저장된 대화를 불러오지 못했습니다.";
  }
  return (
    <InboxView
      initialData={initialData}
      initialLoadError={initialLoadError}
      persistContactChanges
    />
  );
}
