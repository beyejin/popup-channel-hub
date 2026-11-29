import type { ContactAlias, ContactThread, Me, Message } from "../types";

/** 이름이 같은 채널별 상대를 묶고 대화방의 내 메시지를 함께 포함합니다. */
export function groupByContact(messages: Message[], me: Me): ContactThread[] {
  const isMe = (message: Message) =>
    me.aliases.some(
      (alias) =>
        alias.channel === message.channel &&
        (alias.senderId && message.senderId
          ? alias.senderId === message.senderId
          : alias.senderName === message.senderName),
    );
  const rooms = new Map<string, Message[]>();
  for (const message of messages) {
    const key = JSON.stringify([message.channel, message.conversationId]);
    const room = rooms.get(key) ?? [];
    room.push(message);
    rooms.set(key, room);
  }
  const threads = new Map<string, ContactThread>();
  for (const room of rooms.values()) {
    const others = room.filter((message) => !isMe(message));
    const names = new Set(others.map((message) => message.senderName));
    for (const name of names) {
      let thread = threads.get(name);
      if (!thread) {
        thread = {
          contact: { id: `contact:${encodeURIComponent(name)}`, displayName: name, aliases: [] },
          messages: [],
        };
        threads.set(name, thread);
      }
      for (const message of others.filter((item) => item.senderName === name)) {
        const alias: ContactAlias = {
          channel: message.channel,
          senderName: message.senderName,
          ...(message.senderId ? { senderId: message.senderId } : {}),
        };
        if (
          !thread.contact.aliases.some(
            (item) =>
              item.channel === alias.channel &&
              item.senderName === alias.senderName &&
              item.senderId === alias.senderId,
          )
        )
          thread.contact.aliases.push(alias);
      }
      thread.messages.push(
        ...room.filter((message) => isMe(message) || message.senderName === name),
      );
    }
  }
  return [...threads.values()]
    .map((thread) => ({
      ...thread,
      messages: thread.messages.sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt)),
    }))
    .sort(
      (a, b) =>
        Date.parse(b.messages[b.messages.length - 1].sentAt) -
        Date.parse(a.messages[a.messages.length - 1].sentAt),
    );
}
