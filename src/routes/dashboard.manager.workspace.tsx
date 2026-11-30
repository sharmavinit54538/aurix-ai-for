import { createFileRoute } from "@tanstack/react-router";
import { ManagerCategoryPage } from "@/features/portal/manager/pages/ManagerCategoryPage";

export const Route = createFileRoute("/dashboard/manager/workspace")({
  head: () => ({ meta: [{ title: "My Workspace — OFC360" }] }),
  component: () => <ManagerCategoryPage categoryId="workspace" />,
});
