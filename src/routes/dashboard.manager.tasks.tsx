import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const TasksPage = lazyFeaturePage(() => import("@/features/portal/manager/pages/TasksPage"), "TasksPage");

export const Route = createFileRoute("/dashboard/manager/tasks")({
  head: () => ({ meta: [{ title: "Tasks & Assignments — OFC360" }] }),
  component: TasksPage,
});