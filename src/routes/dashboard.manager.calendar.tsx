import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const TeamCalendarPage = lazyFeaturePage(() => import("@/features/portal/manager/pages/TeamCalendarPage"), "TeamCalendarPage");

export const Route = createFileRoute("/dashboard/manager/calendar")({
  head: () => ({ meta: [{ title: "Team Calendar — OFC360" }] }),
  component: TeamCalendarPage,
});