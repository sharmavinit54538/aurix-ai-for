import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { aurix } from "@/lib/aurix-store";
import { checkRouteAccess } from "@/lib/route-guards";
import { hasValidAccessToken } from "@/api/token-utils";
import { isSuperAdmin } from "@/lib/roles";

export const Route = createFileRoute("/dashboard/announcements")({
  beforeLoad: ({ location }) => {
    const user = aurix.get().user;
    const role = user?.role ?? null;
    if (isSuperAdmin(role)) {
      throw redirect({ to: "/dashboard/super-admin" });
    }
    if (!hasValidAccessToken() && !user) {
      throw redirect({ to: "/login", search: { redirect: location.href } });
    }
    const result = checkRouteAccess(location.pathname, role);
    if (!result.allowed && result.redirectPath) {
      throw redirect({ to: result.redirectPath as any });
    }
  },
  component: AnnouncementsLayout,
});

function AnnouncementsLayout() {
  return <Outlet />;
}
