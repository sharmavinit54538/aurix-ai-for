import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";
import { guardAttendanceCheckInRoute } from "@/lib/auth-route-guards";

const PageComponent = lazyFeaturePage(() => import("@/features/attendance/pages/CheckInPage"));

export const Route = createFileRoute("/dashboard/attendance/checkin")({
  beforeLoad: ({ location }) =>
    guardAttendanceCheckInRoute(location.href),
  head: () => ({ meta: [{ title: "Check-In — OFC360" }] }),
  component: PageComponent,
});
