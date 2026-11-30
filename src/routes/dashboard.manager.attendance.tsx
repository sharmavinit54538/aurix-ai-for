import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const AttendanceManagementPage = lazyFeaturePage(() => import("@/features/portal/manager/pages/AttendanceManagementPage"), "AttendanceManagementPage");

export const Route = createFileRoute("/dashboard/manager/attendance")({
  head: () => ({ meta: [{ title: "Team Attendance — OFC360" }] }),
  component: AttendanceManagementPage,
});