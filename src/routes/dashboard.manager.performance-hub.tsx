import { createFileRoute } from "@tanstack/react-router";
import { ManagerCategoryPage } from "@/features/portal/manager/pages/ManagerCategoryPage";

export const Route = createFileRoute("/dashboard/manager/performance-hub")({
  head: () => ({ meta: [{ title: "Performance — OFC360" }] }),
  component: () => <ManagerCategoryPage categoryId="performance" />,
});
