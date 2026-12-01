import { createFileRoute } from "@tanstack/react-router";
import { DashboardShell } from "@/components/aurix/DashboardShell";
import { guardTenantAiRoute } from "@/lib/auth-route-guards";

export const Route = createFileRoute("/ai")({
  beforeLoad: async ({ location }) => guardTenantAiRoute(location.href),
  head: () => ({ meta: [{ title: "AI Hub — OFC360" }] }),
  component: DashboardShell,
});
