import { createFileRoute, Outlet } from "@tanstack/react-router";
import { ManagerSidebar } from "@/features/portal/manager/ManagerSidebar";

export const Route = createFileRoute("/dashboard/manager")({
  head: () => ({ meta: [{ title: "Manager Portal — OFC360" }] }),
  component: ManagerLayout,
});

function ManagerLayout() {
  return (
    <div className="flex min-h-screen bg-background">
      <ManagerSidebar />
      <main className="flex-1 lg:ml-64 min-w-0">
        <div className="p-4 lg:p-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}