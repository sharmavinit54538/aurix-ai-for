type VerificationBypassEnv = {
  DEV: boolean;
  VITE_SKIP_DOCUMENT_VERIFICATION?: string;
};

/** Active only in a Vite development build with an explicit opt-in flag. */
export function isDocumentVerificationDevBypassEnabled(
  env: VerificationBypassEnv = import.meta.env,
): boolean {
  return env.DEV === true && env.VITE_SKIP_DOCUMENT_VERIFICATION === "true";
}
