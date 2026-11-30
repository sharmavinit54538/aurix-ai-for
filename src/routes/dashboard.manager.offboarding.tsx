import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const OffboardingPage = lazyFeaturePage(() => import("@/features/portal/manager/pages/OffboardingPage"), "OffboardingPage");

export const Route = createFileRoute("/dashboard/manager/offboarding")({
  head: () => ({ meta: [{ title: "Team Offboarding — OFC360" }] }),
  component: OffboardingPage,
});