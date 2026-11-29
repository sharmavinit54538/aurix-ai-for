import { createFileRoute, redirect } from "@tanstack/react-router";
import { payrollApi } from "@/services/payroll";

export const Route = createFileRoute("/dashboard/payroll/runs/current/processing")({
  head: () => ({ meta: [{ title: "Payroll Processing — OFC360" }] }),
  beforeLoad: async () => {
    try {
      const dashboard = await payrollApi.getDashboard({ hydrateSections: false });
      const activeRun = dashboard.activeRun ?? dashboard.active_run;
      
      if (!activeRun?.id) {
        throw redirect({
          to: "/dashboard/payroll",
          search: { error: "no_active_run" },
        });
      }
      
      throw redirect({
        to: `/dashboard/payroll/runs/${activeRun.id}/processing`,
        replace: true,
      });
    } catch (err) {
      if (err instanceof Response || (err && typeof err === "object" && "to" in err)) {
        throw err;
      }
      throw redirect({
        to: "/dashboard/payroll",
        search: { error: "failed_to_resolve_run" },
      });
    }
  },
  component: () => null,
});