import { createFileRoute } from "@tanstack/react-router";
import { ManagerCategoryPage } from "@/features/portal/manager/pages/ManagerCategoryPage";

export const Route = createFileRoute("/dashboard/manager/reports-hub")({
  head: () => ({ meta: [{ title: "Reports — OFC360" }] }),
  component: () => <ManagerCategoryPage categoryId="reports" />,
});
