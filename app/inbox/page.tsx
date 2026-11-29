"use client";

import { useState, useSyncExternalStore } from "react";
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
import { useHotkeys, useMediaQuery } from "@astryxdesign/core/hooks";
import { Divider } from "@astryxdesign/core/Divider";
import { Token } from "@astryxdesign/core/Token";
import { Kbd } from "@astryxdesign/core/Kbd";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { ChatMessage, ChatMessageBubble, ChatMessageList } from "@astryxdesign/core/Chat";
import { Layout, LayoutContent, LayoutHeader, LayoutPanel } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Selector } from "@astryxdesign/core/Selector";
import type { ChatMessage as ChatMessageData, ConversationLocation } from "@/lib/conversations";
import {
  CHANNEL_LABELS,
  contactIdentities,
  contactMessages,
  defaultContacts,
  listConversations,
  mergeContacts,
  roomMessages,
  splitContact,
} from "@/lib/conversations";
import { sampleMessageStore } from "@/lib/fixtures/messages";
import type { ReplyStatus } from "@/lib/inquiries";
import { REPLY_STATUS_LABELS, replyStatuses } from "@/lib/inquiries";
import { mergeImport, type SourceChannel } from "@/lib/messages";
import { splitQuotedText } from "@/lib/quotes";
import { parseSearchQuery, searchMessages } from "@/lib/search";
import { ATTACHMENT_KIND_LABELS, attachmentKind } from "./attachments";
import { addNewContacts, slackStatusText, useSlackImport } from "./slack";
import { fullTimeLabel, groupChatTimeline, listTimeLabel, messageTimeLabel } from "./time";

// 서버 렌더와 하이드레이션 중에는 null을 돌려 상대 표기("오늘" 등)를 쓰지 않고,
// 하이드레이션이 끝나면 브라우저의 현재 시각으로 다시 그린다.
const pageOpenedAt = Date.now();
const subscribeNothing = () => () => undefined;
function useNow(): number | null {
  return useSyncExternalStore(
    subscribeNothing,
    () => pageOpenedAt,
    () => null,
  );
}

// 원문의 줄바꿈을 그대로 보여 준다.
const KEEP_LINES = { whiteSpace: "pre-line" } as const;

// 답장 메일의 이전 메일 인용은 접어 둔다(PRD 가정 A-13).
function MessageBody({ bodyText, subject }: { bodyText?: string; subject?: string }) {
  if (bodyText === undefined) return <Text>(본문 없음)</Text>;
  const { body, quoted } = splitQuotedText(bodyText, { subject });
  return (
    <VStack gap={2}>
      <Text textWrap="wrap" style={KEEP_LINES}>
        {body}
      </Text>
      {quoted !== undefined && (
        <Collapsible defaultIsOpen={false} trigger={<Text type="supporting">이전 메일 보기</Text>}>
          <Text type="supporting" textWrap="wrap" style={KEEP_LINES}>
            {quoted}
          </Text>
        </Collapsible>
      )}
    </VStack>
  );
}

// 답함은 표시하지 않고, 답해야 하거나 확인이 필요한 대화만 눈에 띄게 한다(PRD 가정 A-16).
function ReplyBadge({ status }: { status?: ReplyStatus }) {
  if (status === undefined || status === "replied") return null;
  return <Badge variant="info" label={REPLY_STATUS_LABELS[status]} />;
}

const ALL_CHANNELS = "all";
const ALL_STATUSES = "all";
const AWAITING_ONLY = "awaitingReply";

export default function InboxPage() {
  const now = useNow();
  // 가짜 데이터에 슬랙에서 불러온 메시지를 더한다. 상대 목록은 사용자의 합치기를 지키며 새 상대만 더한다.
  const [data, setData] = useState(() => ({
    store: sampleMessageStore,
    contacts: defaultContacts(sampleMessageStore),
  }));
  const { store, contacts } = data;
  const slackState = useSlackImport((batch) => {
    setData((current) => {
      const next = mergeImport(current.store, batch);
      return { store: next, contacts: addNewContacts(current.contacts, next) };
    });
  });
  const slackStatus = slackStatusText(slackState);
  const storeChannels = [...new Set(store.messages.map((message) => message.channel))].sort();
  const items = listConversations(store, contacts);
  const [selected, setSelected] = useState<ConversationLocation | undefined>(() => {
    const first = items.at(0);
    return first && { kind: first.kind, id: first.id };
  });
  const [query, setQuery] = useState("");
  const [highlightId, setHighlightId] = useState<string>();
  const [channelFilter, setChannelFilter] = useState<string>(ALL_CHANNELS);
  const [statusFilter, setStatusFilter] = useState<string>(ALL_STATUSES);
  const statuses = replyStatuses(store, contacts);
  // 반응형 약속: 768px 이하에서는 목록과 대화를 한 화면씩 보여 준다. 더 넓으면 나란히 둔다.
  const isNarrow = useMediaQuery("(max-width: 768px)");
  const [isListShown, setIsListShown] = useState(true);
  const visibleItems = items
    .filter(
      (item) =>
        channelFilter === ALL_CHANNELS || item.channels.includes(channelFilter as SourceChannel),
    )
    .filter((item) => statusFilter === ALL_STATUSES || statuses.get(item.id) === AWAITING_ONLY);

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
  // 대상 상대의 원래 신원은 뗄 수 없으므로 뺀다.
  const splitOptions =
    selected?.kind === "contact"
      ? contactIdentities(store, contacts, selected.id)
          .filter((identity) => `contact:${identity.identityId}` !== selected.id)
          .map((identity) => ({ value: identity.identityId, label: identity.label }))
      : [];

  function open(location: ConversationLocation, messageId?: string) {
    setSelected(location);
    setHighlightId(messageId);
    setIsListShown(false);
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
    setData((current) => ({
      ...current,
      contacts: mergeContacts(current.contacts, selected.id, sourceId),
    }));
  }

  function split(identityId: string | null) {
    if (!identityId || selected?.kind !== "contact") return;
    setData((current) => ({
      ...current,
      contacts: splitContact(current.store, current.contacts, selected.id, identityId),
    }));
  }

  const sidebarBody = (
    <VStack gap={3}>
      {slackStatus !== undefined && (
        <Text type="supporting" role="status">
          {slackStatus}
        </Text>
      )}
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
      {/* 휴대폰에는 키보드가 없으니 단축키 안내를 숨긴다. */}
      {!isNarrow && (
        <HStack gap={2}>
          <Kbd keys="mod+k" />
          <Text type="supporting">검색</Text>
          <Kbd keys="alt+up" />
          <Kbd keys="alt+down" />
          <Text type="supporting">대화 이동</Text>
        </HStack>
      )}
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
      {!parsed.ok && (
        <SegmentedControl
          label="답변 여부"
          size="sm"
          layout="fill"
          value={statusFilter}
          onChange={setStatusFilter}
        >
          <SegmentedControlItem value={ALL_STATUSES} label="전체" />
          <SegmentedControlItem value={AWAITING_ONLY} label="답변 대기만" />
        </SegmentedControl>
      )}
      {!parsed.ok && visibleItems.length === 0 && (
        <EmptyState isCompact title="해당하는 대화 없음" description="필터를 바꿔 보세요." />
      )}
      {parsed.ok ? (
        results.length > 0 ? (
          <List header="검색 결과" hasDividers edge="flush">
            {results.map((result) => (
              <ListItem
                key={result.messageId}
                label={result.subject ?? result.bodyText ?? "(본문 없음)"}
                description={`${CHANNEL_LABELS[result.channel]} · ${fullTimeLabel(result.sentAt)}`}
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
              endContent={
                <VStack gap={1}>
                  <Text type="supporting">{listTimeLabel(item.lastMessageAt, now)}</Text>
                  <ReplyBadge status={statuses.get(item.id)} />
                </VStack>
              }
              isSelected={item.kind === selected?.kind && item.id === selected.id}
              onClick={() => {
                open({ kind: item.kind, id: item.id });
              }}
            />
          ))}
        </List>
      )}
    </VStack>
  );

  const header = (
    <LayoutHeader hasDivider>
      <HStack gap={3}>
        {isNarrow && (
          <Button
            label="목록"
            variant="ghost"
            size="sm"
            onClick={() => {
              setIsListShown(true);
            }}
          />
        )}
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
        {splitOptions.length > 0 && (
          <Selector
            label="합친 사람 나누기"
            isLabelHidden
            variant="secondary"
            size="sm"
            placeholder="합친 사람 나누기"
            options={splitOptions}
            value={null}
            hasClear
            onChange={split}
          />
        )}
        {!isNarrow && <Button label="채널 연결" variant="ghost" size="sm" href="/connections" />}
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
        {groupChatTimeline(messages, now).map((message) =>
          message.type === "day" ? (
            <Divider key={message.key} label={message.label} />
          ) : (
            <article key={message.id} id={`message-${message.id}`}>
              <ChatMessage
                sender={message.isMine ? "user" : "assistant"}
                name={message.senderLabel}
                metadata={
                  <VStack gap={1}>
                    <HStack gap={2}>
                      {message.showTime && (
                        <Text type="supporting">{messageTimeLabel(message.sentAt)}</Text>
                      )}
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
                    <MessageBody bodyText={message.bodyText} subject={message.subject} />
                    {message.attachmentNames.length > 0 && (
                      <HStack gap={2} wrap="wrap" aria-label="첨부 파일">
                        {message.attachmentNames.map((name, index) => (
                          <Token
                            key={`${String(index)}-${name}`}
                            size="sm"
                            color={attachmentKind(name) === "image" ? "blue" : "default"}
                            label={`${ATTACHMENT_KIND_LABELS[attachmentKind(name)]} · ${name}`}
                          />
                        ))}
                      </HStack>
                    )}
                  </VStack>
                </ChatMessageBubble>
              </ChatMessage>
            </article>
          ),
        )}
      </ChatMessageList>
    </LayoutContent>
  );

  return (
    <AppShell>
      {!isNarrow ? (
        <Layout
          start={
            <LayoutPanel width={320} hasDivider label="상대 목록">
              {sidebarBody}
            </LayoutPanel>
          }
          header={header}
          content={conversation}
        />
      ) : isListShown ? (
        <Layout
          header={
            <LayoutHeader hasDivider>
              <HStack gap={3}>
                <Heading level={2}>받은편지함</Heading>
                <Button label="채널 연결" variant="ghost" size="sm" href="/connections" />
              </HStack>
            </LayoutHeader>
          }
          content={
            <LayoutContent label="상대 목록" padding={4}>
              {sidebarBody}
            </LayoutContent>
          }
        />
      ) : (
        <Layout header={header} content={conversation} />
      )}
    </AppShell>
  );
}
