import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const RosterPage = lazyFeaturePage(() => import("@/features/portal/manager/pages/RosterPage"), "RosterPage");

export const Route = createFileRoute("/dashboard/manager/roster")({
  head: () => ({ meta: [{ title: "Roster Management — OFC360" }] }),
  component: RosterPage,
});