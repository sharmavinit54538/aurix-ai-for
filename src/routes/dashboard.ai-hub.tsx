import { createFileRoute, Outlet } from "@tanstack/react-router";
import { guardTenantAiRoute } from "@/lib/auth-route-guards";

export const Route = createFileRoute("/dashboard/ai-hub")({
  beforeLoad: async ({ location }) => guardTenantAiRoute(location.href),
  head: () => ({ meta: [{ title: "AI Hub — OFC360" }] }),
  component: AIHubLayout,
});

function AIHubLayout() {
  return <Outlet />;
}
