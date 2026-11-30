import { createFileRoute } from "@tanstack/react-router";
import { ManagerCategoryPage } from "@/features/portal/manager/pages/ManagerCategoryPage";

export const Route = createFileRoute("/dashboard/manager/leaves-approvals")({
  head: () => ({ meta: [{ title: "Leaves & Approvals — OFC360" }] }),
  component: () => <ManagerCategoryPage categoryId="leaves-approvals" />,
});
