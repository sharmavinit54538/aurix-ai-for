import { createFileRoute } from "@tanstack/react-router";
import { ManagerCategoryPage } from "@/features/portal/manager/pages/ManagerCategoryPage";

export const Route = createFileRoute("/dashboard/manager/my-team")({
  head: () => ({ meta: [{ title: "My Team — OFC360" }] }),
  component: () => <ManagerCategoryPage categoryId="my-team" />,
});
