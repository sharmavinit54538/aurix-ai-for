import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

const OnboardingPage = lazyFeaturePage(() => import("@/features/portal/manager/pages/OnboardingPage"), "OnboardingPage");

export const Route = createFileRoute("/dashboard/manager/onboarding")({
  head: () => ({ meta: [{ title: "Team Onboarding — OFC360" }] }),
  component: OnboardingPage,
});