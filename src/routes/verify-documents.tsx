import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { aurix } from "@/lib/aurix-store";
import { waitForAuth } from "@/lib/auth-bootstrap";
import { isOnboardingFlowEnabled } from "@/lib/onboarding-feature";
import { getDefaultDashboardPath } from "@/lib/role-paths";
import { isUserAuthenticated } from "@/lib/route-guards";

export const Route = createFileRoute("/verify-documents")({
  beforeLoad: async () => {
    if (isOnboardingFlowEnabled || typeof window === "undefined") return;
    await waitForAuth();
    const user = aurix.get().user;
    throw redirect({ to: (isUserAuthenticated() && user ? getDefaultDashboardPath(user) : "/login") as any, replace: true });
  },
  component: VerifyDocumentsLayout,
});

function VerifyDocumentsLayout() {
  return <Outlet />;
}
