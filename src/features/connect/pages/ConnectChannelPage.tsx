import { useParams } from "@tanstack/react-router";
import { ChannelChatView } from "../components/ChannelChatView";
import { ConnectWorkspaceShell } from "../components/ConnectWorkspaceShell";

export function ConnectChannelPage() {
  const { channelId } = useParams({ strict: false }) as { channelId: string };

  return (
    <ConnectWorkspaceShell activeChannelId={channelId}>
      <ChannelChatView key={channelId} channelId={channelId} />
    </ConnectWorkspaceShell>
  );
}
