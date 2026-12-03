import { useParams } from "@tanstack/react-router";
import { DirectMessageView } from "../components/DirectMessageView";
import { ConnectWorkspaceShell } from "../components/ConnectWorkspaceShell";

export function ConnectDmPage() {
  const { conversationId } = useParams({ strict: false }) as { conversationId: string };

  return (
    <ConnectWorkspaceShell activeConversationId={conversationId}>
      <DirectMessageView key={conversationId} conversationId={conversationId} />
    </ConnectWorkspaceShell>
  );
}
