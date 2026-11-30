import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const LeaveManagementPage = lazyFeaturePage(() => import("@/features/portal/manager/pages/LeaveManagementPage"), "LeaveManagementPage");

export const Route = createFileRoute("/dashboard/manager/leaves")({
  head: () => ({ meta: [{ title: "Leave Management — OFC360" }] }),
  component: LeaveManagementPage,
});