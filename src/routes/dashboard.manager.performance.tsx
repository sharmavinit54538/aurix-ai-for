import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const PerformanceManagementPage = lazyFeaturePage(() => import("@/features/portal/manager/pages/PerformanceManagementPage"), "PerformanceManagementPage");

export const Route = createFileRoute("/dashboard/manager/performance")({
  head: () => ({ meta: [{ title: "Team Performance — OFC360" }] }),
  component: PerformanceManagementPage,
});