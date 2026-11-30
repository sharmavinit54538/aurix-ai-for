import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const TimesheetsPage = lazyFeaturePage(() => import("@/features/portal/manager/pages/TimesheetsPage"), "TimesheetsPage");

export const Route = createFileRoute("/dashboard/manager/timesheets")({
  head: () => ({ meta: [{ title: "Timesheets — OFC360" }] }),
  component: TimesheetsPage,
});