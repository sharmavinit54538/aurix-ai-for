import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AccessDeniedState } from "@/features/superAdmin/components/SuperAdminStates";
import { useCurrentRole } from "@/lib/use-current-role";

/**
 * Layout for every /dashboard/super-admin/* page.
 *
 * Route-level guards prevent non-super-admin roles from entering; this check
 * re-verifies on render so child Super Admin pages and API calls never mount
 * for unauthorized roles.
 */
function SuperAdminLayout() {
  const role = useCurrentRole();
  if (role !== "super_admin") {
    return <AccessDeniedState />;
  }
  return <Outlet />;
}

export const Route = createFileRoute("/dashboard/super-admin")({
  head: () => ({ meta: [{ title: "Super Admin — OFC360" }] }),
  component: SuperAdminLayout,
});
