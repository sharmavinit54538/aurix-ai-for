import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";
import { ManagerDashboard } from "@/features/portal/manager/ManagerDashboard";

const ManagerDashboardPage = lazyFeaturePage(() => import("@/features/portal/manager/ManagerDashboard"), "ManagerDashboard");

export const Route = createFileRoute("/dashboard/manager/")({
  head: () => ({ meta: [{ title: "Manager Dashboard — OFC360" }] }),
  component: ManagerDashboardPage,
});