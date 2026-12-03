import { MessageSquare, Users, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConnectWorkspaceShell } from "../components/ConnectWorkspaceShell";

export function ConnectRootPage() {
  return (
    <ConnectWorkspaceShell>
      {({ openNewChannel, openNewDm }) => (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center bg-background/50">
          <div className="h-14 w-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-4">
            <MessageSquare className="h-7 w-7" />
          </div>

          <h2 className="font-display text-xl font-bold tracking-tight text-foreground">
            Welcome to OFC360 Connect
          </h2>
          <p className="mt-2 text-sm text-muted-foreground max-w-md">
            Collaborate in real time with your team. Select a channel on the left, start a direct message, or host a voice/video huddle.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button
              onClick={openNewChannel}
              className="gap-2 cursor-pointer shadow-sm"
            >
              <Plus className="h-4 w-4" />
              Create Channel
            </Button>

            <Button
              variant="outline"
              onClick={openNewDm}
              className="gap-2 cursor-pointer shadow-sm"
            >
              <Users className="h-4 w-4" />
              Colleague Directory
            </Button>
          </div>
        </div>
      )}
    </ConnectWorkspaceShell>
  );
}
