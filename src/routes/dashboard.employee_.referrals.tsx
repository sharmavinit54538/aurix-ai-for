import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const PageComponent = lazyFeaturePage(
  () => import("@/features/portal/employee/components/EmployeeReferralsView"),
  "EmployeeReferralsView",
);

export const Route = createFileRoute("/dashboard/employee_/referrals")({
  head: () => ({ meta: [{ title: "Employee Referrals — OFC360" }] }),
  component: PageComponent,
});
