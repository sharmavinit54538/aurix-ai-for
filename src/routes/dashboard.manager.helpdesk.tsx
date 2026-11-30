import { createFileRoute } from "@tanstack/react-router";
import { ManagerCategoryPage } from "@/features/portal/manager/pages/ManagerCategoryPage";

export const Route = createFileRoute("/dashboard/manager/helpdesk")({
  head: () => ({ meta: [{ title: "Helpdesk — OFC360" }] }),
  component: () => <ManagerCategoryPage categoryId="helpdesk" />,
});
