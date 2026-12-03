import { createFileRoute } from "@tanstack/react-router";
import { lazyFeaturePage } from "@/lib/lazyFeaturePage";

// Employee invitation emails use this URL. The onboarding page handles the
// public token validation and account activation flow.
const PageComponent = lazyFeaturePage(() => import("@/pages/OnboardingPage"));

export const Route = createFileRoute("/employee/activate")({
  head: () => ({ meta: [{ title: "Activate Employee Account — OFC360" }] }),
  component: PageComponent,
});
