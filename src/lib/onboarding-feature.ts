/** Set VITE_ENABLE_ONBOARDING=true to restore onboarding and document verification gates. */
export const isOnboardingFlowEnabled = import.meta.env.VITE_ENABLE_ONBOARDING === "true";

export function isPausedOnboardingDestination(path: string): boolean {
  return !isOnboardingFlowEnabled && /(^|\/)(?:onboarding|employee-onboarding|verify-documents)(?:\/|$)/.test(path);
}
