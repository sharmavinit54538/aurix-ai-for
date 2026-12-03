import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { connectApi } from "../connectApi";
import { realtimeClient } from "../services/realtimeClient";
import type { Channel, DirectConversation } from "../types";
import { ConnectSidebar } from "./ConnectSidebar";
import { ColleagueSearchModal } from "./ColleagueSearchModal";
import { ChannelCreateDialog } from "./ChannelCreateDialog";
import { SoundSettingsDialog } from "./SoundSettingsDialog";

export interface ConnectWorkspaceRenderActions {
  openNewChannel: () => void;
  openNewDm: () => void;
  openSoundSettings: () => void;
  loading: boolean;
}

interface ConnectWorkspaceShellProps {
  activeChannelId?: string;
  activeConversationId?: string;
  children: ReactNode | ((actions: ConnectWorkspaceRenderActions) => ReactNode);
}

export function ConnectWorkspaceShell({
  activeChannelId,
  activeConversationId,
  children,
}: ConnectWorkspaceShellProps) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [conversations, setConversations] = useState<DirectConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [sidebarError, setSidebarError] = useState<string | null>(null);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [createChannelOpen, setCreateChannelOpen] = useState(false);
  const [soundSettingsOpen, setSoundSettingsOpen] = useState(false);

  const loadSidebarData = useCallback(async () => {
    setSidebarError(null);
    try {
      const [chList, dmList] = await Promise.all([
        connectApi.listChannels(),
        connectApi.listConversations(),
      ]);
      setChannels(chList);
      setConversations(dmList);
    } catch {
      setSidebarError("Unable to load channels and conversations.");
      toast.error("Failed to load channels and direct messages");
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRetrySidebar = useCallback(() => {
    setLoading(true);
    void loadSidebarData();
  }, [loadSidebarData]);

  useEffect(() => {
    realtimeClient.connect();
    loadSidebarData();

    const unbind = realtimeClient.onReconnect(() => {
      loadSidebarData();
    });
    const unbindMessage = realtimeClient.on("message.created", loadSidebarData);

    return () => {
      unbind();
      unbindMessage();
    };
  }, [loadSidebarData]);

  const hasActiveChat = Boolean(activeChannelId || activeConversationId);
  const openNewChannel = useCallback(() => setCreateChannelOpen(true), []);
  const openNewDm = useCallback(() => setSearchModalOpen(true), []);
  const openSoundSettings = useCallback(() => setSoundSettingsOpen(true), []);

  return (
    <div
      data-testid="connect-workspace-shell"
      className="flex flex-1 min-h-0 max-h-full h-[calc(var(--connect-viewport-height,100dvh)-var(--dashboard-navbar-height,4rem))] md:h-[calc(var(--connect-viewport-height,100dvh)-var(--dashboard-navbar-height,4rem)-2rem)] w-full min-w-0 overflow-hidden bg-card md:rounded-xl md:border md:border-border md:shadow-xs"
    >
      <ConnectSidebar
        channels={channels}
        conversations={conversations}
        activeChannelId={activeChannelId}
        activeConversationId={activeConversationId}
        isLoading={loading}
        error={sidebarError}
        onRetry={handleRetrySidebar}
        onOpenNewChannel={openNewChannel}
        onOpenNewDm={openNewDm}
        onOpenSoundSettings={openSoundSettings}
        className={
          hasActiveChat
            ? "hidden md:flex md:w-72 lg:w-80"
            : "flex w-full md:w-72 lg:w-80"
        }
      />

      <div
        className={`flex-1 min-w-0 min-h-0 overflow-hidden flex-col ${
          hasActiveChat ? "flex w-full" : "hidden md:flex"
        }`}
      >
        {typeof children === "function"
          ? children({ openNewChannel, openNewDm, openSoundSettings, loading })
          : children}
      </div>

      <ColleagueSearchModal
        open={searchModalOpen}
        onOpenChange={setSearchModalOpen}
      />
      <ChannelCreateDialog
        open={createChannelOpen}
        onOpenChange={setCreateChannelOpen}
        onCreated={(newCh) => setChannels((prev) => [...prev, newCh])}
      />
      <SoundSettingsDialog
        open={soundSettingsOpen}
        onOpenChange={setSoundSettingsOpen}
      />
    </div>
  );
}
