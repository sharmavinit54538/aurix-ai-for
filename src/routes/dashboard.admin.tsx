import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const PageComponent = lazyFeaturePage(() => import("@/features/portal/itAdmin/ItOperationsPage"));

export const Route = createFileRoute("/dashboard/admin")({
  head: () => ({ meta: [{ title: "IT Operations — OFC360" }] }),
  component: PageComponent,
});
