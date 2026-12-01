import type { Contact } from "@/lib/conversations";
import type { Identity } from "@/lib/messages";

function nameKey(name: string): string {
  return name
    .split(/[/(（]/, 1)[0]
    .trim()
    .normalize("NFKC")
    .toLocaleLowerCase();
}

export function suggestPeople(
  contacts: Contact[],
  identities: Identity[],
  selectedId: string,
  allowedIds: string[],
): { id: string; label: string; channels: string[]; reason: string }[] {
  const byId = new Map(identities.map((identity) => [identity.id, identity]));
  const selected = contacts.find((contact) => contact.id === selectedId);
  const source =
    selected?.identityIds.flatMap((id) => {
      const identity = byId.get(id);
      return identity ? [identity] : [];
    }) ?? [];
  return contacts.flatMap((contact) => {
    if (contact.id === selectedId || !allowedIds.includes(contact.id)) return [];
    const targets = contact.identityIds.flatMap((id) => {
      const identity = byId.get(id);
      return identity && !selected?.identityIds.includes(id) ? [identity] : [];
    });
    let reason = "";
    for (const left of source)
      for (const right of targets) {
        if (left.channel === right.channel) continue;
        if (
          left.externalId.includes("@") &&
          left.externalId.toLowerCase() === right.externalId.toLowerCase()
        ) {
          reason = "이메일이 같아요";
        } else if (
          !reason &&
          nameKey(left.displayName).length >= 2 &&
          nameKey(left.displayName) === nameKey(right.displayName)
        ) {
          reason = "이름이 비슷해요";
        }
      }
    return reason
      ? [
          {
            id: contact.id,
            label: contact.displayName,
            channels: [...new Set(targets.map((item) => item.channel))],
            reason,
          },
        ]
      : [];
  });
}
