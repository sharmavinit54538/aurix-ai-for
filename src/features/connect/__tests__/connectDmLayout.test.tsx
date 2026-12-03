import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConnectDmPage } from "../pages/ConnectDmPage";
import { ConnectRootPage } from "../pages/ConnectRootPage";
import { ConnectChannelPage } from "../pages/ConnectChannelPage";
import { connectApi } from "../connectApi";
import { realtimeClient } from "../services/realtimeClient";
import { aurix } from "@/lib/aurix-store";
import { isRouteExcluded } from "@/components/common/BackButton";
import {
  formatDateSeparator,
  getParticipantDisplayName,
  getParticipantRoleText,
  isSameCalendarDay,
  shouldGroupWithPrevious,
} from "../utils/messageFeed";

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
      getChannel: vi.fn(),
      getChannelMessages: vi.fn(),
      getMessageThread: vi.fn(),
      markConversationRead: vi.fn().mockResolvedValue(undefined),
      markChannelRead: vi.fn().mockResolvedValue(undefined),
    },
  };
});

const mockedApi = vi.mocked(connectApi);

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
}

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = createTestQueryClient();
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("Connect DM / Chat Responsive Layout & Messaging Feed", () => {
  const now = new Date();
  const twoMinutesAgo = new Date(now.getTime() - 2 * 60 * 1000).toISOString();
  const oneMinuteAgo = new Date(now.getTime() - 1 * 60 * 1000).toISOString();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  beforeEach(() => {
    vi.clearAllMocks();
    mockParams = { conversationId: "conv-1" };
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

    vi.spyOn(realtimeClient, "connect").mockImplementation(() => {});
    vi.spyOn(realtimeClient, "sendTyping").mockImplementation(() => {});
    vi.spyOn(realtimeClient, "on").mockImplementation(() => () => {});
    vi.spyOn(realtimeClient, "onReconnect").mockImplementation(() => () => {});

    mockedApi.listChannels.mockResolvedValue([
      {
        id: "ch-1",
        name: "general",
        isPrivate: false,
        memberCount: 12,
        unreadCount: 0,
      },
    ]);

    mockedApi.listConversations.mockResolvedValue([
      {
        id: "conv-1",
        participant: {
          id: "peer-1",
          name: "Priya Nair With Very Long Enterprise Display Name",
          email: "priya@ofc360.com",
          designation: "Senior People Partner",
          department: "Human Resources",
          presence: "online",
        },
        unreadCount: 0,
      },
      {
        id: "conv-2",
        participant: {
          id: "peer-2",
          name: "Rohan Mehta",
          email: "rohan@ofc360.com",
          presence: "away",
        },
        unreadCount: 2,
      },
    ]);

    mockedApi.getChannel.mockResolvedValue({
      id: "ch-1",
      name: "general",
      topic: "Company announcements",
      isPrivate: false,
      memberCount: 12,
      unreadCount: 0,
    });
    mockedApi.getChannelMessages.mockResolvedValue({
      items: [],
      hasMore: false,
    });
    mockedApi.getMessageThread.mockResolvedValue([]);

    mockedApi.getConversationMessages.mockResolvedValue({
      items: [
        {
          id: "m-0",
          conversationId: "conv-1",
          senderId: "peer-1",
          senderName: "Priya Nair",
          content: "Yesterday's onboarding note",
          isPinned: false,
          isEdited: false,
          attachments: [],
          reactions: [],
          replyCount: 0,
          createdAt: yesterday,
        },
        {
          id: "m-1",
          conversationId: "conv-1",
          senderId: "peer-1",
          senderName: "Priya Nair",
          content: "Hey! Check this link: https://example.com/very/long/unbroken/enterprise/url/path/without/spaces/for/overflow/check",
          isPinned: false,
          isEdited: false,
          attachments: [],
          reactions: [],
          replyCount: 0,
          createdAt: twoMinutesAgo,
        },
        {
          id: "m-2",
          conversationId: "conv-1",
          senderId: "peer-1",
          senderName: "Priya Nair",
          content: "Follow-up grouped message in same window",
          isPinned: false,
          isEdited: false,
          attachments: [],
          reactions: [],
          replyCount: 0,
          createdAt: oneMinuteAgo,
        },
        {
          id: "m-3",
          conversationId: "conv-1",
          senderId: "user-me",
          senderName: "Aarav Sharma",
          content: "Got it, reviewing now!",
          isPinned: false,
          isEdited: false,
          attachments: [],
          reactions: [],
          replyCount: 0,
          createdAt: now.toISOString(),
        },
      ],
      hasMore: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    aurix.reset();
  });

  it("formats date separators, consecutive message grouping, and participant metadata", () => {
    expect(isSameCalendarDay(twoMinutesAgo, oneMinuteAgo)).toBe(true);
    expect(isSameCalendarDay(yesterday, now.toISOString())).toBe(false);
    expect(formatDateSeparator(now.toISOString(), now)).toBe("Today");
    expect(formatDateSeparator(yesterday, now)).toBe("Yesterday");

    const baseMsg = {
      id: "1",
      senderId: "peer-1",
      senderName: "Priya",
      content: "Hi",
      isPinned: false,
      isEdited: false,
      attachments: [],
      reactions: [],
      replyCount: 0,
      createdAt: twoMinutesAgo,
    };
    const groupedMsg = { ...baseMsg, id: "2", createdAt: oneMinuteAgo };
    const otherSenderMsg = { ...baseMsg, id: "3", senderId: "user-me", createdAt: oneMinuteAgo };

    expect(shouldGroupWithPrevious(baseMsg, groupedMsg)).toBe(true);
    expect(shouldGroupWithPrevious(baseMsg, otherSenderMsg)).toBe(false);

    expect(
      getParticipantDisplayName({
        id: "peer-1",
        name: "Priya Nair",
        email: "priya@ofc360.com",
      })
    ).toBe("Priya Nair");
    expect(
      getParticipantRoleText({
        id: "peer-1",
        name: "Priya Nair",
        email: "priya@ofc360.com",
        designation: "HR Lead",
        department: "People Ops",
      })
    ).toBe("HR Lead · People Ops");
  });

  it("wires /dashboard/connect parent route with Outlet and excludes Connect routes from global BackButton", async () => {
    const { Route } = await import("@/routes/dashboard.connect");
    const Layout = Route.options.component as React.ComponentType;
    render(<Layout />);
    expect(screen.getByTestId("connect-outlet")).toBeInTheDocument();

    expect(isRouteExcluded("/dashboard/connect")).toBe(true);
    expect(isRouteExcluded("/dashboard/connect/dm/conv-1")).toBe(true);
    expect(isRouteExcluded("/dashboard/connect/channels/ch-1")).toBe(true);
    expect(isRouteExcluded("/dashboard/workforce")).toBe(false);
  });

  it("renders mobile full-width conversation list on ConnectRootPage and hides sidebar on mobile when DM is active", async () => {
    const { unmount } = renderWithQuery(<ConnectRootPage />);
    await waitFor(() => expect(mockedApi.listConversations).toHaveBeenCalled());

    const rootSidebar = screen.getByTestId("connect-sidebar");
    expect(rootSidebar.className).toContain("w-full");
    expect(rootSidebar.className).toContain("md:w-72");
    expect(rootSidebar.className).toContain("lg:w-80");

    unmount();

    renderWithQuery(<ConnectDmPage />);
    await waitFor(() => expect(screen.getByTestId("dm-chat-header")).toBeInTheDocument());

    const shell = screen.getByTestId("connect-workspace-shell");
    expect(shell.className).toContain("flex-1");
    expect(shell.className).toContain("max-h-full");
    expect(shell.className).toContain("--dashboard-navbar-height");
    expect(shell.className).toContain("--connect-viewport-height");
    expect(shell.className).toContain("overflow-hidden");
    expect(shell.className).toContain("min-h-0");

    const dmSidebar = screen.getByTestId("connect-sidebar");
    expect(dmSidebar.className).toContain("hidden");
    expect(dmSidebar.className).toContain("md:flex");
    expect(dmSidebar.className).toContain("md:w-72");
    expect(dmSidebar.className).toContain("lg:w-80");
  });

  it("renders sticky DM header with mobile back button, truncated name, role subtitle, online dot, and non-wrapping actions", async () => {
    renderWithQuery(<ConnectDmPage />);

    const header = await screen.findByTestId("dm-chat-header");
    expect(header.className).toContain("shrink-0");
    expect(header.className).toContain("h-14");

    const backBtn = screen.getByTestId("mobile-dm-back-btn");
    expect(backBtn.className).toContain("md:hidden");
    fireEvent.click(backBtn);
    expect(mockNavigate).toHaveBeenCalledWith({ to: "/dashboard/connect" });

    expect(screen.getByTestId("dm-presence-indicator")).toBeInTheDocument();
    const heading = screen.getByRole("heading", { name: /Priya Nair/i });
    expect(heading.className).toContain("truncate");
    expect(header).toHaveTextContent("Senior People Partner · Human Resources · Online");

    // Toggle participant details drawer
    fireEvent.click(screen.getByRole("button", { name: "Conversation details" }));
    expect(screen.getByRole("button", { name: "Close details" })).toBeInTheDocument();
  });

  it("renders date separators, grouped messages, constrained break-word bubbles, and sends messages with min-h-[40px] composer targets", async () => {
    mockedApi.sendConversationMessage.mockResolvedValueOnce({
      id: "m-4",
      conversationId: "conv-1",
      senderId: "user-me",
      senderName: "Aarav Sharma",
      content: "Sent from responsive composer",
      isPinned: false,
      isEdited: false,
      attachments: [],
      reactions: [],
      replyCount: 0,
      createdAt: new Date().toISOString(),
    });

    renderWithQuery(<ConnectDmPage />);

    const feed = await screen.findByTestId("dm-message-feed");
    expect(feed.className).toContain("flex-1");
    expect(feed.className).toContain("min-h-0");
    expect(feed.className).toContain("overflow-y-auto");

    const separators = screen.getAllByTestId("message-date-separator");
    expect(separators).toHaveLength(2);
    expect(separators[0]).toHaveTextContent("Yesterday");
    expect(separators[1]).toHaveTextContent("Today");

    const rows = screen.getAllByTestId("dm-message-row");
    expect(rows[0]).toHaveAttribute("data-grouped", "false");
    expect(rows[1]).toHaveAttribute("data-grouped", "false");
    expect(rows[2]).toHaveAttribute("data-grouped", "true");
    expect(rows[3]).toHaveAttribute("data-own", "true");

    const bubbles = screen.getAllByTestId("message-bubble");
    expect(bubbles[1].parentElement?.parentElement?.className).toContain("max-w-[85%]");
    expect(bubbles[1].parentElement?.parentElement?.className).toContain("sm:max-w-[70%]");
    expect(bubbles[1].innerHTML).toContain("break-words");
    expect(bubbles[1].innerHTML).toContain("whitespace-pre-wrap");

    const attachBtn = screen.getByRole("button", { name: "Attach file" });
    const sendBtn = screen.getByRole("button", { name: "Send message" });
    expect(attachBtn.className).toContain("min-h-[40px]");
    expect(sendBtn.className).toContain("min-h-[40px]");

    const input = screen.getByLabelText("Message input");
    fireEvent.change(input, { target: { value: "Sent from responsive composer" } });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(mockedApi.sendConversationMessage).toHaveBeenCalledWith(
        "conv-1",
        expect.objectContaining({
          content: "Sent from responsive composer",
          attachments: [],
          clientMessageId: expect.any(String),
        })
      );
      expect(feed).toHaveTextContent("Sent from responsive composer");
    });

    // Open thread sidebar and verify responsive overlay on mobile/tablet (xl:static)
    const replyBtns = screen.getAllByRole("button", { name: "Reply in thread" });
    fireEvent.click(replyBtns[0]);
    const threadHeading = await screen.findByRole("heading", { name: "Thread" });
    expect(threadHeading).toBeInTheDocument();
    const threadPanel = threadHeading.closest("div.border-l");
    expect(threadPanel?.className).toContain("xl:static");
    expect(threadPanel?.className).toContain("w-full");
  });

  it("applies mobile single-pane and desktop split-pane layout on ConnectChannelPage too", async () => {
    mockParams = { channelId: "ch-1" };
    mockedApi.getChannelMessages.mockResolvedValueOnce({
      items: [
        {
          id: "ch-m-1",
          channelId: "ch-1",
          senderId: "peer-1",
          senderName: "Priya Nair",
          content: "Architecture diagram attached",
          isPinned: false,
          isEdited: false,
          attachments: [
            {
              fileId: "img-1",
              url: "https://example.com/diagram.png",
              name: "diagram.png",
              size: 4096,
              mimeType: "image/png",
            },
          ],
          reactions: [],
          replyCount: 0,
          createdAt: now.toISOString(),
        },
      ],
      hasMore: false,
    });

    renderWithQuery(<ConnectChannelPage />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "general" })).toBeInTheDocument();
    });

    const sidebar = screen.getByTestId("connect-sidebar");
    expect(sidebar.className).toContain("hidden");
    expect(sidebar.className).toContain("md:flex");

    const backBtn = screen.getByTestId("mobile-channel-back-btn");
    expect(backBtn.className).toContain("md:hidden");
    fireEvent.click(backBtn);
    expect(mockNavigate).toHaveBeenCalledWith({ to: "/dashboard/connect" });

    // Image attachment renders constrained within available width & actions remain reachable on touch
    const img = screen.getByAltText("diagram.png");
    expect(img.className).toContain("max-w-full");
    expect(screen.getByRole("button", { name: "More message options" })).toBeInTheDocument();
  });

  it("exposes accessible sidebar actions, search filtering, and error retry recovery", async () => {
    mockedApi.listChannels.mockRejectedValueOnce(new Error("Network error"));
    renderWithQuery(<ConnectRootPage />);

    const errorBox = await screen.findByTestId("connect-sidebar-error");
    expect(errorBox).toHaveTextContent("Unable to load channels and conversations.");

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("general")).toBeInTheDocument();
    });

    // Mobile quick actions + section actions
    expect(screen.getAllByRole("button", { name: "Create Channel" }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole("button", { name: "Colleague Directory" }).length).toBeGreaterThanOrEqual(2);

    // Search filters DMs & clears cleanly
    const searchInput = screen.getByLabelText("Search channels or direct messages");
    fireEvent.change(searchInput, { target: { value: "Rohan" } });
    expect(screen.getByText("Rohan Mehta")).toBeInTheDocument();
    expect(screen.queryByText(/Priya Nair/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText(/Priya Nair/)).toBeInTheDocument();
  });

  it("renders error state with retry and keeps mobile back button on DM API failure", async () => {
    mockedApi.getConversationMessages.mockRejectedValueOnce(new Error("DM fetch failed"));
    renderWithQuery(<ConnectDmPage />);

    const errBanner = await screen.findByTestId("dm-feed-error");
    expect(errBanner).toHaveTextContent("Unable to load direct message history.");
    expect(screen.getByTestId("mobile-dm-back-btn")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.getByText("Got it, reviewing now!")).toBeInTheDocument();
    });
  });
});
