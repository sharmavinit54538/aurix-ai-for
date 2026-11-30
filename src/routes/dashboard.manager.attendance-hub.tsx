import { createFileRoute } from "@tanstack/react-router";
import { ManagerCategoryPage } from "@/features/portal/manager/pages/ManagerCategoryPage";

export const Route = createFileRoute("/dashboard/manager/attendance-hub")({
  head: () => ({ meta: [{ title: "Attendance — OFC360" }] }),
  component: () => <ManagerCategoryPage categoryId="attendance" />,
});
