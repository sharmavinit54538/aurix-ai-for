import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const TeamManagementPage = lazyFeaturePage(() => import("@/features/portal/manager/pages/TeamManagementPage"), "TeamManagementPage");

export const Route = createFileRoute("/dashboard/manager/team")({
  head: () => ({ meta: [{ title: "My Team — OFC360" }] }),
  component: TeamManagementPage,
});