import { createFileRoute } from "@tanstack/react-router";
import { ManagerCategoryPage } from "@/features/portal/manager/pages/ManagerCategoryPage";

export const Route = createFileRoute("/dashboard/manager/tasks-hub")({
  head: () => ({ meta: [{ title: "Tasks — OFC360" }] }),
  component: () => <ManagerCategoryPage categoryId="tasks" />,
});
