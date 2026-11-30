import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const ApprovalsCenterPage = lazyFeaturePage(() => import("@/features/portal/manager/pages/ApprovalsCenterPage"), "ApprovalsCenterPage");

export const Route = createFileRoute("/dashboard/manager/approvals")({
  head: () => ({ meta: [{ title: "Approvals Center — OFC360" }] }),
  component: ApprovalsCenterPage,
});