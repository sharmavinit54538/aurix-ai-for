import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConnectDmPage } from "../pages/ConnectDmPage";
import { ConnectChannelPage } from "../pages/ConnectChannelPage";
import {
  connectApi,
  mapMessage,
  reconcileMessages,
} from "../connectApi";
import { realtimeClient } from "../services/realtimeClient";
import { soundService } from "../services/soundService";
import { aurix } from "@/lib/aurix-store";
import { resetUnreadDedupeCacheForTests } from "../utils/connectCacheSync";
import { toast } from "sonner";
import type { Message } from "../types";

const mockNavigate = vi.fn();
let mockParams: Record<string, string> = { conversationId: "conv-1" };

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opt: any) => ({ ...opt, options: opt }),
  Outlet: () => <div data-testid="connect-outlet" />,
  Link: ({
    children,
    to,
    className,
    ...rest
  }: {
    children?: React.ReactNode;
    to?: string;
    className?: string;
    [key: string]: any;
  }) => (
    <a href={typeof to === "string" ? to : "#"} className={className} {...rest}>
      {children}
    </a>
  ),
  useParams: () => mockParams,
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: "/dashboard/connect/dm/conv-1", search: {} }),
  useRouter: () => ({ history: { back: vi.fn(), location: { state: {} } } }),
}));

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("../connectApi", async () => {
  const actual = await vi.importActual<typeof import("../connectApi")>("../connectApi");
  return {
    ...actual,
    connectApi: {
      ...actual.connectApi,
      listChannels: vi.fn(),
      listConversations: vi.fn(),
      getConversationMessages: vi.fn(),
      sendConversationMessage: vi.fn(),
      markConversationRead: vi.fn().mockResolvedValue(undefined),
      getChannel: vi.fn(),
      getChannelMessages: vi.fn(),
      sendChannelMessage: vi.fn(),
      markChannelRead: vi.fn().mockResolvedValue(undefined),
      getMessageThread: vi.fn(),
    },
  };
});

const mockedApi = vi.mocked(connectApi);

function createDeferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("Connect Real-Time Messaging, Optimistic UI & Cache Sync", () => {
  let eventHandlers: Map<string, Set<(payload: unknown) => void>>;
  let reconnectHandlers: Set<() => void>;
  let statusHandlers: Set<(status: "connecting" | "open" | "closed") => void>;
  let currentRealtimeStatus: "connecting" | "open" | "closed";

  const emitWs = (event: string, payload: unknown) => {
    act(() => {
      eventHandlers.get(event)?.forEach((fn) => fn(payload));
    });
  };

  const emitStatus = (next: "connecting" | "open" | "closed") => {
    currentRealtimeStatus = next;
    act(() => {
      statusHandlers.forEach((fn) => fn(next));
    });
  };

  const emitReconnect = () => {
    act(() => {
      reconnectHandlers.forEach((fn) => fn());
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetUnreadDedupeCacheForTests();
    mockParams = { conversationId: "conv-1" };
    eventHandlers = new Map();
    reconnectHandlers = new Set();
    statusHandlers = new Set();
    currentRealtimeStatus = "open";

    aurix.set({
      user: {
        id: "user-me",
        fullName: "Aarav Sharma",
        email: "aarav@ofc360.com",
        phone: "",
        role: "hr_admin",
        companyId: "comp-1",
        emailVerified: true,
        onboardingComplete: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
    });

    vi.spyOn(soundService, "playMessageChime").mockImplementation(() => {});
    vi.spyOn(realtimeClient, "connect").mockImplementation(() => {});
    vi.spyOn(realtimeClient, "sendTyping").mockImplementation(() => {});
    vi.spyOn(realtimeClient, "joinRoom").mockImplementation(() => {});
    vi.spyOn(realtimeClient, "leaveRoom").mockImplementation(() => {});
    vi.spyOn(realtimeClient, "getStatus").mockImplementation(() => currentRealtimeStatus);
    vi.spyOn(realtimeClient, "isOpen").mockImplementation(() => currentRealtimeStatus === "open");
    vi.spyOn(realtimeClient, "on").mockImplementation((event, handler) => {
      if (!eventHandlers.has(event)) eventHandlers.set(event, new Set());
      eventHandlers.get(event)!.add(handler as (payload: unknown) => void);
      return () => {
        eventHandlers.get(event)?.delete(handler as (payload: unknown) => void);
      };
    });
    vi.spyOn(realtimeClient, "onReconnect").mockImplementation((cb) => {
      reconnectHandlers.add(cb);
      return () => reconnectHandlers.delete(cb);
    });
    vi.spyOn(realtimeClient, "onStatusChange").mockImplementation((cb) => {
      statusHandlers.add(cb);
      cb(currentRealtimeStatus);
      return () => statusHandlers.delete(cb);
    });

    mockedApi.listChannels.mockResolvedValue([
      {
        id: "ch-1",
        name: "general",
        isPrivate: false,
        memberCount: 5,
        unreadCount: 0,
      },
    ]);

    mockedApi.listConversations.mockResolvedValue([
      {
        id: "conv-1",
        participant: {
          id: "peer-1",
          name: "Priya Nair",
          email: "priya@ofc360.com",
          presence: "online",
        },
        lastMessage: {
          content: "Previous DM preview",
          createdAt: new Date(Date.now() - 60_000).toISOString(),
        },
        unreadCount: 0,
      },
      {
        id: "conv-2",
        participant: {
          id: "peer-2",
          name: "Rohan Mehta",
          email: "rohan@ofc360.com",
          presence: "online",
        },
        lastMessage: {
          content: "Older thread",
          createdAt: new Date(Date.now() - 120_000).toISOString(),
        },
        unreadCount: 0,
      },
    ]);

    mockedApi.getConversationMessages.mockResolvedValue({
      items: [
        {
          id: "m-1",
          conversationId: "conv-1",
          senderId: "peer-1",
          senderName: "Priya Nair",
          content: "Initial ping",
          isPinned: false,
          isEdited: false,
          attachments: [],
          reactions: [],
          replyCount: 0,
          createdAt: new Date(Date.now() - 60_000).toISOString(),
        },
      ],
      hasMore: false,
    });

    mockedApi.getChannel.mockResolvedValue({
      id: "ch-1",
      name: "general",
      isPrivate: false,
      memberCount: 5,
      unreadCount: 0,
    });
    mockedApi.getChannelMessages.mockResolvedValue({
      items: [],
      hasMore: false,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    aurix.reset();
  });

  it("displays optimistic message immediately with Sending status, clears input, and reconciles on API resolve", async () => {
    const deferred = createDeferred<Message>();
    mockedApi.sendConversationMessage.mockReturnValueOnce(deferred.promise);

    renderWithQuery(<ConnectDmPage />);
    const feed = await screen.findByTestId("dm-message-feed");
    expect(feed).toHaveTextContent("Initial ping");

    const input = screen.getByLabelText("Message input") as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "Instant optimistic hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    // Input cleared immediately & optimistic bubble renders without waiting for POST
    await waitFor(() => {
      expect(input.value).toBe("");
      expect(feed).toHaveTextContent("Instant optimistic hello");
      expect(screen.getByTestId("message-status-sending")).toBeInTheDocument();
    });

    const sentPayload = mockedApi.sendConversationMessage.mock.calls[0][1];
    expect(sentPayload.clientMessageId).toBeTruthy();

    await act(async () => {
      deferred.resolve({
        id: "srv-101",
        conversationId: "conv-1",
        clientMessageId: sentPayload.clientMessageId,
        senderId: "user-me",
        senderName: "Aarav Sharma",
        content: "Instant optimistic hello",
        isPinned: false,
        isEdited: false,
        attachments: [],
        reactions: [],
        replyCount: 0,
        createdAt: new Date().toISOString(),
        status: "sent",
      });
    });

    await waitFor(() => {
      expect(screen.queryByTestId("message-status-sending")).not.toBeInTheDocument();
      expect(within(feed).getAllByText("Instant optimistic hello")).toHaveLength(1);
      expect(within(screen.getByTestId("connect-sidebar")).getByText("Instant optimistic hello")).toBeInTheDocument();
    });
  });

  it("marks failed message cleanly, preserves text, and retries with identical clientMessageId without duplication", async () => {
    mockedApi.sendConversationMessage.mockRejectedValueOnce(new Error("Network timeout"));

    renderWithQuery(<ConnectDmPage />);
    const feed = await screen.findByTestId("dm-message-feed");
    await within(feed).findByText("Initial ping");

    const input = screen.getByLabelText("Message input");
    fireEvent.change(input, { target: { value: "Needs retry delivery" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    const retryBtn = await within(feed).findByTestId("message-retry-button");
    expect(retryBtn).toBeInTheDocument();
    expect(within(feed).getByTestId("message-status-failed")).toBeInTheDocument();
    expect(within(feed).getByText("Needs retry delivery")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalled();

    const firstClientId = mockedApi.sendConversationMessage.mock.calls[0][1].clientMessageId;
    mockedApi.sendConversationMessage.mockResolvedValueOnce({
      id: "srv-retry-1",
      conversationId: "conv-1",
      clientMessageId: firstClientId,
      senderId: "user-me",
      senderName: "Aarav Sharma",
      content: "Needs retry delivery",
      isPinned: false,
      isEdited: false,
      attachments: [],
      reactions: [],
      replyCount: 0,
      createdAt: new Date().toISOString(),
      status: "sent",
    });

    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("message-retry-button")).not.toBeInTheDocument();
      expect(screen.queryByTestId("message-status-failed")).not.toBeInTheDocument();
      expect(within(feed).getAllByText("Needs retry delivery")).toHaveLength(1);
    });

    expect(mockedApi.sendConversationMessage).toHaveBeenCalledTimes(2);
    const secondClientId = mockedApi.sendConversationMessage.mock.calls[1][1].clientMessageId;
    expect(secondClientId).toBe(firstClientId);
  });

  it("handles WS arriving before POST response without duplicating the message", async () => {
    const deferred = createDeferred<Message>();
    mockedApi.sendConversationMessage.mockReturnValueOnce(deferred.promise);

    renderWithQuery(<ConnectDmPage />);
    const feed = await screen.findByTestId("dm-message-feed");
    await within(feed).findByText("Initial ping");

    const input = screen.getByLabelText("Message input");
    fireEvent.change(input, { target: { value: "WS beat HTTP" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => expect(mockedApi.sendConversationMessage).toHaveBeenCalledTimes(1));
    const clientMessageId = mockedApi.sendConversationMessage.mock.calls[0][1].clientMessageId!;

    // Simulate WS delivering the canonical server message BEFORE HTTP POST returns
    emitWs("message.created", {
      id: "srv-race-1",
      conversation_id: "conv-1",
      conversation_type: "dm",
      client_message_id: clientMessageId,
      sender_id: "user-me",
      sender_name: "Aarav Sharma",
      content: "WS beat HTTP",
      created_at: new Date().toISOString(),
    });

    await waitFor(() => {
      expect(screen.queryByTestId("message-status-sending")).not.toBeInTheDocument();
      expect(within(feed).getAllByText("WS beat HTTP")).toHaveLength(1);
    });

    // Now resolve POST response and send another duplicate WS event
    await act(async () => {
      deferred.resolve({
        id: "srv-race-1",
        conversationId: "conv-1",
        clientMessageId,
        senderId: "user-me",
        senderName: "Aarav Sharma",
        content: "WS beat HTTP",
        isPinned: false,
        isEdited: false,
        attachments: [],
        reactions: [],
        replyCount: 0,
        createdAt: new Date().toISOString(),
        status: "sent",
      });
    });

    emitWs("message.created", {
      id: "srv-race-1",
      conversation_id: "conv-1",
      client_message_id: clientMessageId,
      sender_id: "user-me",
      sender_name: "Aarav Sharma",
      content: "WS beat HTTP",
      created_at: new Date().toISOString(),
    });

    expect(within(feed).getAllByText("WS beat HTTP")).toHaveLength(1);
  });

  it("keeps two rapid identical messages distinct via separate clientMessageIds", async () => {
    renderWithQuery(<ConnectDmPage />);
    const feed = await screen.findByTestId("dm-message-feed");
    await within(feed).findByText("Initial ping");

    mockedApi.sendConversationMessage
      .mockImplementationOnce(async (_convId, payload) => ({
        id: "srv-dup-1",
        conversationId: "conv-1",
        clientMessageId: payload.clientMessageId,
        senderId: "user-me",
        senderName: "Aarav Sharma",
        content: "Ping",
        isPinned: false,
        isEdited: false,
        attachments: [],
        reactions: [],
        replyCount: 0,
        createdAt: new Date(Date.now() + 10).toISOString(),
      }))
      .mockImplementationOnce(async (_convId, payload) => ({
        id: "srv-dup-2",
        conversationId: "conv-1",
        clientMessageId: payload.clientMessageId,
        senderId: "user-me",
        senderName: "Aarav Sharma",
        content: "Ping",
        isPinned: false,
        isEdited: false,
        attachments: [],
        reactions: [],
        replyCount: 0,
        createdAt: new Date(Date.now() + 20).toISOString(),
      }));

    const input = screen.getByLabelText("Message input");
    fireEvent.change(input, { target: { value: "Ping" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    fireEvent.change(input, { target: { value: "Ping" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(within(feed).getAllByText("Ping")).toHaveLength(2);
    });
    const cid1 = mockedApi.sendConversationMessage.mock.calls[0][1].clientMessageId;
    const cid2 = mockedApi.sendConversationMessage.mock.calls[1][1].clientMessageId;
    expect(cid1).not.toBe(cid2);
  });

  it("updates sidebar previews, ordering, and unread counts on real-time events without touching active unread", async () => {
    renderWithQuery(<ConnectDmPage />);
    await screen.findByText("Initial ping");

    // 1. Peer sends message in INACTIVE conversation conv-2 -> conv-2 moves to top with unread badge 1
    emitWs("message.created", {
      id: "m-inactive-1",
      conversation_id: "conv-2",
      conversation_type: "dm",
      sender_id: "peer-2",
      sender_name: "Rohan Mehta",
      content: "Urgent update in conv-2",
      created_at: new Date().toISOString(),
    });

    await waitFor(() => {
      expect(screen.getByText("Urgent update in conv-2")).toBeInTheDocument();
      const sidebar = screen.getByTestId("connect-sidebar");
      expect(sidebar).toHaveTextContent("1");
    });

    // Duplicate event with same ID must NOT double-increment unread count
    emitWs("message.created", {
      id: "m-inactive-1",
      conversation_id: "conv-2",
      conversation_type: "dm",
      sender_id: "peer-2",
      sender_name: "Rohan Mehta",
      content: "Urgent update in conv-2",
      created_at: new Date().toISOString(),
    });
    expect(screen.getByTestId("connect-sidebar")).toHaveTextContent("1");

    // 2. Peer sends message in ACTIVE conversation conv-1 -> feed renders instantly & markConversationRead fires
    emitWs("message.created", {
      id: "m-active-1",
      conversation_id: "conv-1",
      conversation_type: "dm",
      sender_id: "peer-1",
      sender_name: "Priya Nair",
      content: "Live message in active DM",
      created_at: new Date().toISOString(),
    });

    await waitFor(() => {
      expect(screen.getByTestId("dm-message-feed")).toHaveTextContent("Live message in active DM");
      expect(mockedApi.markConversationRead).toHaveBeenCalledWith("conv-1");
    });
  });

  it("polls incrementally while disconnected and stops polling once WS reconnects", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    renderWithQuery(<ConnectDmPage />);
    const feed = await screen.findByTestId("dm-message-feed");
    await within(feed).findByText("Initial ping");

    // Clear initial calls
    mockedApi.getConversationMessages.mockClear();
    mockedApi.getConversationMessages.mockResolvedValueOnce({
      items: [
        {
          id: "m-polled-1",
          conversationId: "conv-1",
          senderId: "peer-1",
          senderName: "Priya Nair",
          content: "Delivered via polling fallback",
          isPinned: false,
          isEdited: false,
          attachments: [],
          reactions: [],
          replyCount: 0,
          createdAt: new Date().toISOString(),
        },
      ],
      hasMore: false,
    });

    // Drop WS -> triggers 4s polling fallback using `after: "m-1"`
    emitStatus("closed");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4100);
    });

    await waitFor(() => {
      expect(mockedApi.getConversationMessages).toHaveBeenCalledWith("conv-1", {
        limit: 50,
        after: "m-1",
      });
      expect(within(feed).getByText("Delivered via polling fallback")).toBeInTheDocument();
    });

    // Reconnect WS -> triggers catch-up & clears polling interval
    mockedApi.getConversationMessages.mockClear();
    mockedApi.getConversationMessages.mockResolvedValueOnce({ items: [], hasMore: false });
    emitStatus("open");
    emitReconnect();

    await waitFor(() => {
      expect(mockedApi.getConversationMessages).toHaveBeenCalledWith("conv-1", {
        limit: 50,
        after: "m-polled-1",
      });
    });

    mockedApi.getConversationMessages.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8500);
    });
    expect(mockedApi.getConversationMessages).not.toHaveBeenCalled();
  });

  it("joins channel WS room and renders optimistic channel messages cleanly", async () => {
    mockParams = { channelId: "ch-1" };
    mockedApi.sendChannelMessage.mockResolvedValueOnce({
      id: "ch-srv-1",
      channelId: "ch-1",
      senderId: "user-me",
      senderName: "Aarav Sharma",
      content: "Channel real-time ping",
      isPinned: false,
      isEdited: false,
      attachments: [],
      reactions: [],
      replyCount: 0,
      createdAt: new Date().toISOString(),
    });

    const { unmount } = renderWithQuery(<ConnectChannelPage />);
    const input = await screen.findByLabelText("Message input");
    await waitFor(() => {
      expect(realtimeClient.joinRoom).toHaveBeenCalledWith("channel:ch-1");
    });

    fireEvent.change(input, { target: { value: "Channel real-time ping" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(screen.getByTestId("channel-message-feed")).toHaveTextContent("Channel real-time ping");
    });

    unmount();
    expect(realtimeClient.leaveRoom).toHaveBeenCalledWith("channel:ch-1");
  });

  it("maps nested { message } WS payloads cleanly and reconciles older pagination without losing optimistic entries", () => {
    const mapped = mapMessage({
      conversation_id: "conv-1",
      message: {
        id: "srv-nested-1",
        conversation_id: "conv-1",
        client_message_id: "cid-nested",
        sender_id: "peer-1",
        sender_name: "Priya",
        content: "Nested payload works",
        thread_count: 3,
        attachments: [
          {
            id: "att-1",
            file_name: "spec.pdf",
            file_url: "/api/v1/connect/files/1/download",
            file_type: "application/pdf",
            file_size: 2048,
          },
        ],
        created_at: "2026-12-03T10:00:00.000Z",
      },
    });

    expect(mapped.id).toBe("srv-nested-1");
    expect(mapped.clientMessageId).toBe("cid-nested");
    expect(mapped.replyCount).toBe(3);
    expect(mapped.attachments[0]).toEqual({
      fileId: "att-1",
      name: "spec.pdf",
      url: "/api/v1/connect/files/1/download",
      mimeType: "application/pdf",
      size: 2048,
    });

    const olderPage: Message[] = [
      {
        id: "m-0",
        conversationId: "conv-1",
        senderId: "peer-1",
        senderName: "Priya",
        content: "Older",
        isPinned: false,
        isEdited: false,
        attachments: [],
        reactions: [],
        replyCount: 0,
        createdAt: "2026-12-03T08:00:00.000Z",
      },
    ];
    const current: Message[] = [
      {
        ...olderPage[0],
        id: "m-1",
        content: "Existing",
        createdAt: "2026-12-03T09:00:00.000Z",
      },
      {
        ...olderPage[0],
        id: "temp-pending-1",
        clientMessageId: "pending-1",
        content: "Pending optimistic",
        createdAt: "2026-12-03T10:00:00.000Z",
        status: "sending",
      },
    ];

    const reconciled = reconcileMessages(olderPage, current);
    expect(reconciled.map((m) => m.id)).toEqual(["m-0", "m-1", "temp-pending-1"]);
  });
});
