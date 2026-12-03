import { useState } from "react";
import { Link } from "@tanstack/react-router";
import type { Channel, DirectConversation, PresenceStatus } from "../types";
import { useMyPresence } from "../stores/presenceStore";
import { cn } from "@/lib/utils";
import {
  Hash,
  Lock,
  Plus,
  Search,
  Volume2,
  Phone,
  Video,
  ChevronDown,
  Users,
  X,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface ConnectSidebarProps {
  channels: Channel[];
  conversations: DirectConversation[];
  onOpenNewChannel: () => void;
  onOpenNewDm: () => void;
  onOpenSoundSettings: () => void;
  activeChannelId?: string;
  activeConversationId?: string;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  className?: string;
}

export function ConnectSidebar({
  channels,
  conversations,
  onOpenNewChannel,
  onOpenNewDm,
  onOpenSoundSettings,
  activeChannelId,
  activeConversationId,
  isLoading = false,
  error = null,
  onRetry,
  className,
}: ConnectSidebarProps) {
  const [filterQuery, setFilterQuery] = useState("");
  const { myStatus, setMyStatus } = useMyPresence();

  const filteredChannels = channels.filter((c) =>
    c.name.toLowerCase().includes(filterQuery.toLowerCase())
  );

  const filteredDms = conversations.filter((d) =>
    d.participant.name.toLowerCase().includes(filterQuery.toLowerCase())
  );

  const getStatusColor = (status?: PresenceStatus) => {
    switch (status) {
      case "online":
        return "bg-emerald-500";
      case "away":
        return "bg-amber-500";
      case "offline":
        return "bg-neutral-400";
      default:
        return "";
    }
  };

  return (
    <aside
      aria-label="Connect conversations"
      data-testid="connect-sidebar"
      className={cn(
        "flex h-full min-h-0 w-full md:w-72 lg:w-80 flex-col md:border-r border-border bg-card/60 shrink-0 select-none overflow-hidden",
        className
      )}
    >
      {/* Top Header & Search Bar */}
      <div className="shrink-0 p-3 border-b border-border space-y-2.5">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground text-xs font-bold shadow-xs">
              C
            </span>
            <span className="font-display text-sm font-semibold tracking-tight text-foreground truncate">
              Connect
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-9 w-9 min-h-[36px] min-w-[36px] p-0 cursor-pointer text-muted-foreground hover:text-foreground"
              title="Sound Preferences"
              aria-label="Sound Preferences"
              onClick={onOpenSoundSettings}
            >
              <Volume2 className="h-4 w-4" />
            </Button>

            <Button
              asChild
              size="sm"
              variant="ghost"
              className="h-9 w-9 min-h-[36px] min-w-[36px] p-0 cursor-pointer text-muted-foreground hover:text-foreground"
            >
              <Link to="/dashboard/calls" aria-label="Calls History" title="Calls History">
                <Phone className="h-4 w-4" />
              </Link>
            </Button>

            <Button
              asChild
              size="sm"
              variant="ghost"
              className="h-9 w-9 min-h-[36px] min-w-[36px] p-0 cursor-pointer text-muted-foreground hover:text-foreground"
            >
              <Link to="/dashboard/meetings" aria-label="Meetings" title="Meetings">
                <Video className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>

        {/* Quick Filter */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            placeholder="Search channels or DMs..."
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            aria-label="Search channels or direct messages"
            className="w-full min-h-[38px] rounded-lg border border-border bg-background pl-8 pr-8 py-1.5 text-base md:text-xs text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-ring/40"
          />
          {filterQuery ? (
            <button
              type="button"
              onClick={() => setFilterQuery("")}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {/* Mobile Quick Actions when browsing list */}
        <div className="grid grid-cols-2 gap-2 md:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenNewChannel}
            aria-label="Create Channel"
            title="Create Channel"
            className="h-9 min-h-[36px] min-w-0 px-2.5 text-xs gap-1.5 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Create Channel</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenNewDm}
            aria-label="Colleague Directory"
            title="Colleague Directory"
            className="h-9 min-h-[36px] min-w-0 px-2.5 text-xs gap-1.5 cursor-pointer"
          >
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span className="min-[390px]:hidden truncate">Directory</span>
            <span className="hidden min-[390px]:inline truncate">Colleague Directory</span>
          </Button>
        </div>
      </div>

      {/* Scrollable Navigation List */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-2 py-3 space-y-5">
        {error && !isLoading && (channels.length === 0 || conversations.length === 0) ? (
          <div
            data-testid="connect-sidebar-error"
            className="mx-1 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-center space-y-2"
          >
            <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <AlertCircle className="h-4 w-4" />
            </div>
            <p className="text-xs font-medium text-foreground">{error}</p>
            {onRetry ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRetry}
                className="h-8 gap-1.5 text-xs cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* CHANNELS SECTION */}
        <div className="space-y-0.5">
          <div className="flex items-center justify-between px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
            <span className="truncate">Channels</span>
            <button
              type="button"
              onClick={onOpenNewChannel}
              className="inline-flex h-9 w-9 min-h-[36px] min-w-[36px] md:h-7 md:w-7 md:min-h-0 md:min-w-0 items-center justify-center rounded-md hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors shrink-0"
              title="Create Channel"
              aria-label="Create Channel"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {isLoading && channels.length === 0 ? (
            <div className="space-y-1.5 px-2 py-1">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-9 rounded-lg bg-muted/50 animate-pulse" />
              ))}
            </div>
          ) : filteredChannels.length === 0 ? (
            <div className="px-2 py-1 text-xs text-muted-foreground/70 italic">
              {filterQuery ? "No channels match" : "No channels yet"}
            </div>
          ) : (
            filteredChannels.map((c) => {
              const isActive = activeChannelId === c.id;
              return (
                <Link
                  key={c.id}
                  to="/dashboard/connect/channels/$channelId"
                  params={{ channelId: c.id }}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex min-h-[44px] md:min-h-[40px] items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors cursor-pointer ${
                    isActive
                      ? "bg-primary/10 text-primary font-semibold"
                      : "font-medium text-muted-foreground hover:bg-accent/70 hover:text-foreground"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {c.isPrivate ? (
                      <Lock className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    ) : (
                      <Hash className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    )}
                    <span className="truncate">{c.name}</span>
                  </div>

                  {c.unreadCount > 0 ? (
                    <span className="ml-2 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold leading-none text-primary-foreground shrink-0">
                      {c.unreadCount}
                    </span>
                  ) : null}
                </Link>
              );
            })
          )}
        </div>

        {/* DIRECT MESSAGES SECTION */}
        <div className="space-y-0.5">
          <div className="flex items-center justify-between px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
            <span className="truncate">Direct Messages</span>
            <button
              type="button"
              onClick={onOpenNewDm}
              className="inline-flex h-9 w-9 min-h-[36px] min-w-[36px] md:h-7 md:w-7 md:min-h-0 md:min-w-0 items-center justify-center rounded-md hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors shrink-0"
              title="Start Direct Message"
              aria-label="Start Direct Message"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {isLoading && conversations.length === 0 ? (
            <div className="space-y-1.5 px-2 py-1">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-10 rounded-lg bg-muted/50 animate-pulse" />
              ))}
            </div>
          ) : filteredDms.length === 0 ? (
            <div className="px-2 py-1 text-xs text-muted-foreground/70 italic">
              {filterQuery ? "No DMs match" : "No conversations yet"}
            </div>
          ) : (
            filteredDms.map((conv) => {
              const isActive = activeConversationId === conv.id;
              return (
                <Link
                  key={conv.id}
                  to="/dashboard/connect/dm/$conversationId"
                  params={{ conversationId: conv.id }}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex min-h-[44px] items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors cursor-pointer ${
                    isActive
                      ? "bg-primary/10 text-primary font-semibold"
                      : "font-medium text-muted-foreground hover:bg-accent/70 hover:text-foreground"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="relative h-7 w-7 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[11px] font-semibold overflow-hidden">
                      {conv.participant.avatar ? (
                        <img
                          src={conv.participant.avatar}
                          alt={conv.participant.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        conv.participant.name.slice(0, 1).toUpperCase()
                      )}
                      {conv.participant.presence ? (
                        <span
                          className={`absolute bottom-0 right-0 h-2 w-2 rounded-full ring-2 ring-card ${getStatusColor(
                            conv.participant.presence
                          )}`}
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate leading-tight">{conv.participant.name}</div>
                      {conv.participant.designation || conv.lastMessage?.content ? (
                        <div className="truncate text-[11px] font-normal text-muted-foreground/80 mt-0.5">
                          {conv.lastMessage?.content || conv.participant.designation}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {conv.unreadCount > 0 ? (
                    <span className="ml-1 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold leading-none text-primary-foreground shrink-0">
                      {conv.unreadCount}
                    </span>
                  ) : null}
                </Link>
              );
            })
          )}
        </div>
      </div>

      {/* User Presence Footer Bar */}
      <div className="shrink-0 p-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] md:pb-2.5 border-t border-border bg-card/50 flex items-center justify-between">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Set presence status"
              className="flex min-h-[40px] items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-accent transition-colors text-xs text-left cursor-pointer w-full"
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ring-1 ring-background shrink-0 ${getStatusColor(
                  myStatus
                )}`}
              />
              <span className="flex-1 capitalize font-medium text-foreground truncate">
                {myStatus}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-40 max-w-[calc(100vw-2rem)]">
            <DropdownMenuItem
              onClick={() => setMyStatus("online")}
              className="text-xs gap-2 cursor-pointer"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Online
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => setMyStatus("away")}
              className="text-xs gap-2 cursor-pointer"
            >
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              Away
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => setMyStatus("offline")}
              className="text-xs gap-2 cursor-pointer"
            >
              <span className="h-2 w-2 rounded-full bg-neutral-400" />
              Offline
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}
