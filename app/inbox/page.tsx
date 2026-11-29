"use client";

import { useState } from "react";
import {
  AppShell,
  Avatar,
  Badge,
  Button,
  Collapsible,
  EmptyState,
  Heading,
  HStack,
  Text,
  TextInput,
  VStack,
} from "@astryxdesign/core";
import { useHotkeys } from "@astryxdesign/core/hooks";
import { Kbd } from "@astryxdesign/core/Kbd";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { ChatMessage, ChatMessageBubble, ChatMessageList } from "@astryxdesign/core/Chat";
import { Layout, LayoutContent, LayoutHeader, LayoutPanel } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Selector } from "@astryxdesign/core/Selector";
import type { ChatMessage as ChatMessageData, ConversationLocation } from "@/lib/conversations";
import {
  CHANNEL_LABELS,
  contactMessages,
  defaultContacts,
  listConversations,
  mergeContacts,
  roomMessages,
} from "@/lib/conversations";
import { sampleMessageStore } from "@/lib/fixtures/messages";
import type { SourceChannel } from "@/lib/messages";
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

function timeParts(sentAt: string): Record<string, string> {
  return Object.fromEntries(
    koreanTimeParts.formatToParts(new Date(sentAt)).map((part) => [part.type, part.value]),
  );
}

function formatTime(sentAt: string): string {
  const parts = timeParts(sentAt);
  return `${parts.year}. ${parts.month}. ${parts.day}. ${parts.hour}:${parts.minute}`;
}

/** 목록용 짧은 시각. 연도를 뺀다. */
function formatShortTime(sentAt: string): string {
  const parts = timeParts(sentAt);
  return `${parts.month}. ${parts.day}. ${parts.hour}:${parts.minute}`;
}

const store = sampleMessageStore;
const ALL_CHANNELS = "all";
const storeChannels = [...new Set(store.messages.map((message) => message.channel))].sort();

export default function InboxPage() {
  const [contacts, setContacts] = useState(() => defaultContacts(store));
  const items = listConversations(store, contacts);
  const [selected, setSelected] = useState<ConversationLocation | undefined>(() => {
    const first = items.at(0);
    return first && { kind: first.kind, id: first.id };
  });
  const [query, setQuery] = useState("");
  const [highlightId, setHighlightId] = useState<string>();
  const [channelFilter, setChannelFilter] = useState<string>(ALL_CHANNELS);
  const visibleItems =
    channelFilter === ALL_CHANNELS
      ? items
      : items.filter((item) => item.channels.includes(channelFilter as SourceChannel));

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

  // 목록에서 위아래 대화로 이동한다. 지금 대화가 목록에 없으면 첫 대화를 연다.
  function moveSelection(step: number) {
    const index = visibleItems.findIndex(
      (item) => item.kind === selected?.kind && item.id === selected.id,
    );
    const next = visibleItems.at(index === -1 ? 0 : Math.max(0, index + step));
    if (next) open({ kind: next.kind, id: next.id });
  }

  useHotkeys([
    {
      keys: "mod+k",
      allowInInputs: true,
      onPress: () => {
        document.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
      },
    },
    {
      keys: "alt+ArrowUp",
      onPress: () => {
        moveSelection(-1);
      },
    },
    {
      keys: "alt+ArrowDown",
      onPress: () => {
        moveSelection(1);
      },
    },
  ]);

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
        <HStack gap={2}>
          <Kbd keys="mod+k" />
          <Text type="supporting">검색</Text>
          <Kbd keys="alt+up" />
          <Kbd keys="alt+down" />
          <Text type="supporting">대화 이동</Text>
        </HStack>
        {storeChannels.length > 1 && !parsed.ok && (
          <SegmentedControl
            label="채널"
            size="sm"
            layout="fill"
            value={channelFilter}
            onChange={setChannelFilter}
          >
            <SegmentedControlItem value={ALL_CHANNELS} label="전체" />
            {storeChannels.map((channel) => (
              <SegmentedControlItem key={channel} value={channel} label={CHANNEL_LABELS[channel]} />
            ))}
          </SegmentedControl>
        )}
        {parsed.ok ? (
          results.length > 0 ? (
            <List header="검색 결과" hasDividers edge="flush">
              {results.map((result) => (
                <ListItem
                  key={result.messageId}
                  label={result.subject ?? result.bodyText ?? "(본문 없음)"}
                  description={`${CHANNEL_LABELS[result.channel]} · ${formatShortTime(result.sentAt)}`}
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
          <List hasDividers edge="flush">
            {visibleItems.map((item) => (
              <ListItem
                key={item.id}
                align="first-line"
                startContent={
                  <Avatar
                    name={item.title}
                    size="md"
                    shape={item.kind === "room" ? "rounded" : "circle"}
                    tooltip={false}
                  />
                }
                label={item.title}
                description={
                  <VStack gap={0}>
                    <Text type="supporting" maxLines={1}>
                      {item.preview}
                    </Text>
                    <Text type="supporting" size="sm">
                      {item.channels.map((channel) => CHANNEL_LABELS[channel]).join(" · ")}
                      {item.kind === "room" ? " 대화방" : ""}
                    </Text>
                  </VStack>
                }
                endContent={<Text type="supporting">{formatShortTime(item.lastMessageAt)}</Text>}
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
        <Button label="채널 연결" variant="ghost" size="sm" href="/connections" />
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
