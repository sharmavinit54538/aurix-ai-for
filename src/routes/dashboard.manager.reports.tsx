import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const ReportsPage = lazyFeaturePage(() => import("@/features/portal/manager/pages/ReportsPage"), "ReportsPage");

export const Route = createFileRoute("/dashboard/manager/reports")({
  head: () => ({ meta: [{ title: "Reports — OFC360" }] }),
  component: ReportsPage,
});