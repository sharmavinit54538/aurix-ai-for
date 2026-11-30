import { ModuleHubView } from "@/components/aurix/ModuleHubView";
import {
  getManagerCategoryById,
  type ManagerCategoryId,
} from "../managerDashboardLinks";

export function ManagerCategoryPage({
  categoryId,
}: {
  categoryId: Exclude<ManagerCategoryId, "overview">;
}) {
  const category = getManagerCategoryById(categoryId);
  if (!category) {
    return null;
  }

  return <ModuleHubView modules={category.modules} columns={2} />;
}
