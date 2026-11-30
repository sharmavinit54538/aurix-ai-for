import { createFileRoute } from "@tanstack/react-router";
import { ManagerCategoryPage } from "@/features/portal/manager/pages/ManagerCategoryPage";

export const Route = createFileRoute("/dashboard/manager/settings")({
  head: () => ({ meta: [{ title: "Settings — OFC360" }] }),
  component: () => <ManagerCategoryPage categoryId="settings" />,
});
