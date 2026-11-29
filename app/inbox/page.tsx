"use client";

import { useState } from "react";
import {
  AppShell,
  Badge,
  Collapsible,
  EmptyState,
  Heading,
  HStack,
  Text,
  TextInput,
  VStack,
} from "@astryxdesign/core";
import { ChatMessage, ChatMessageBubble, ChatMessageList } from "@astryxdesign/core/Chat";
import { Layout, LayoutContent, LayoutHeader, LayoutPanel } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Selector } from "@astryxdesign/core/Selector";
import type { ChatMessage as ChatMessageData, ConversationLocation } from "@/lib/conversations";
import {
  contactMessages,
  defaultContacts,
  listConversations,
  mergeContacts,
  roomMessages,
} from "@/lib/conversations";
import { sampleMessageStore } from "@/lib/fixtures/messages";
import { parseSearchQuery, searchMessages } from "@/lib/search";

// 저장은 UTC, 화면은 한국 시간(PRD 가정 A-12)
// NOTE: 서버(Node)와 브라우저의 "오전/AM" 표기가 달라 하이드레이션이 깨지므로 숫자만 꺼내 조립한다.
const koreanTimeParts = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function formatTime(sentAt: string): string {
  const parts = Object.fromEntries(
    koreanTimeParts.formatToParts(new Date(sentAt)).map((part) => [part.type, part.value]),
  );
  return `${parts.year}. ${parts.month}. ${parts.day}. ${parts.hour}:${parts.minute}`;
}

const store = sampleMessageStore;

export default function InboxPage() {
  const [contacts, setContacts] = useState(() => defaultContacts(store));
  const items = listConversations(store, contacts);
  const [selected, setSelected] = useState<ConversationLocation | undefined>(() => {
    const first = items.at(0);
    return first && { kind: first.kind, id: first.id };
  });
  const [query, setQuery] = useState("");
  const [highlightId, setHighlightId] = useState<string>();

  const parsed = parseSearchQuery(query);
  const results = parsed.ok ? searchMessages(store, contacts, parsed.query) : [];
  const current = items.find((item) => item.kind === selected?.kind && item.id === selected.id);
  const messages: ChatMessageData[] =
    selected?.kind === "contact"
      ? contactMessages(store, contacts, selected.id)
      : selected
        ? roomMessages(store, selected.id)
        : [];
  const mergeOptions = items
    .filter((item) => item.kind === "contact" && item.id !== selected?.id)
    .map((item) => ({ value: item.id, label: item.title }));

  function open(location: ConversationLocation, messageId?: string) {
    setSelected(location);
    setHighlightId(messageId);
    if (messageId) {
      requestAnimationFrame(() => {
        document
          .getElementById(`message-${messageId}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
  }

  function merge(sourceId: string | null) {
    if (!sourceId || selected?.kind !== "contact") return;
    setContacts((list) => mergeContacts(list, selected.id, sourceId));
  }

  const sidebar = (
    <LayoutPanel width={320} hasDivider label="상대 목록">
      <VStack gap={3}>
        <TextInput
          label="검색"
          isLabelHidden
          type="search"
          startIcon="search"
          placeholder="상대 이름, 제목, 본문 검색"
          value={query}
          onChange={setQuery}
          hasClear
        />
        {parsed.ok ? (
          results.length > 0 ? (
            <List header="검색 결과" hasDividers edge="flush">
              {results.map((result) => (
                <ListItem
                  key={result.messageId}
                  label={result.subject ?? result.bodyText ?? "(본문 없음)"}
                  description={formatTime(result.sentAt)}
                  onClick={() => {
                    const location = result.locations.at(0);
                    if (location) open(location, result.messageId);
                  }}
                />
              ))}
            </List>
          ) : (
            <EmptyState isCompact title="결과 없음" description="다른 검색어로 찾아보세요." />
          )
        ) : (
          <List header="상대" hasDividers edge="flush">
            {items.map((item) => (
              <ListItem
                key={item.id}
                label={item.title}
                description={formatTime(item.lastMessageAt)}
                endContent={item.kind === "room" ? <Badge label="대화방" /> : undefined}
                isSelected={item.kind === selected?.kind && item.id === selected.id}
                onClick={() => {
                  open({ kind: item.kind, id: item.id });
                }}
              />
            ))}
          </List>
        )}
      </VStack>
    </LayoutPanel>
  );

  const header = (
    <LayoutHeader hasDivider>
      <HStack gap={3}>
        <Heading level={2}>{current?.title ?? "대화를 고르세요"}</Heading>
        {selected?.kind === "contact" && mergeOptions.length > 0 && (
          <Selector
            label="같은 사람으로 합치기"
            isLabelHidden
            variant="secondary"
            size="sm"
            placeholder="같은 사람으로 합치기"
            options={mergeOptions}
            value={null}
            hasClear
            onChange={merge}
          />
        )}
      </HStack>
    </LayoutHeader>
  );

  const conversation = (
    <LayoutContent label="대화">
      <ChatMessageList
        align="top"
        emptyState={
          <EmptyState title="메시지가 없습니다" description="왼쪽에서 대화를 고르세요." />
        }
      >
        {messages.map((message) => (
          <article key={message.id} id={`message-${message.id}`}>
            <ChatMessage
              sender={message.isMine ? "user" : "assistant"}
              name={message.senderLabel}
              metadata={
                <VStack gap={1}>
                  <HStack gap={2}>
                    <Text type="supporting">{formatTime(message.sentAt)}</Text>
                    {message.id === highlightId && <Badge variant="info" label="검색한 메시지" />}
                  </HStack>
                  {message.ccNames.length > 0 && (
                    <Collapsible
                      defaultIsOpen={false}
                      trigger={<Text type="supporting">참조된 사람 보기</Text>}
                    >
                      <Text type="supporting">{message.ccNames.join(", ")}</Text>
                    </Collapsible>
                  )}
                </VStack>
              }
            >
              <ChatMessageBubble>
                <VStack gap={1}>
                  {message.subject && <Text weight="semibold">{message.subject}</Text>}
                  <Text textWrap="wrap">{message.bodyText ?? "(본문 없음)"}</Text>
                </VStack>
              </ChatMessageBubble>
            </ChatMessage>
          </article>
        ))}
      </ChatMessageList>
    </LayoutContent>
  );

  return (
    <AppShell>
      <Layout start={sidebar} header={header} content={conversation} />
    </AppShell>
  );
}
