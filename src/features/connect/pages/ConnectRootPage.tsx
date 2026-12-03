import { MessageSquare, Users, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConnectWorkspaceShell } from "../components/ConnectWorkspaceShell";

export function ConnectRootPage() {
  return (
    <ConnectWorkspaceShell>
      {({ openNewChannel, openNewDm }) => (
        <div className="flex flex-1 min-h-0 min-w-0 flex-col items-center justify-center overflow-y-auto p-6 md:p-8 text-center bg-background/50">
          <div className="h-14 w-14 shrink-0 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-4">
            <MessageSquare className="h-7 w-7" />
          </div>

          <h2 className="font-display text-xl md:text-2xl font-bold tracking-tight text-foreground">
            Welcome to OFC360 Connect
          </h2>
          <p className="mt-2 text-sm text-muted-foreground max-w-md">
            Collaborate in real time with your team. Select a channel on the left, start a direct message, or host a voice/video huddle.
          </p>

          <div className="mt-6 flex w-full max-w-md flex-wrap items-center justify-center gap-3">
            <Button
              onClick={openNewChannel}
              className="min-h-[40px] gap-2 cursor-pointer shadow-sm"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>Create Channel</span>
            </Button>

            <Button
              variant="outline"
              onClick={openNewDm}
              className="min-h-[40px] gap-2 cursor-pointer shadow-sm"
            >
              <Users className="h-4 w-4 shrink-0" />
              <span>Colleague Directory</span>
            </Button>
          </div>
        </div>
      )}
    </ConnectWorkspaceShell>
  );
}
