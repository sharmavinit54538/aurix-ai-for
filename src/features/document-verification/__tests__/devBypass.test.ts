import { describe, expect, it } from "vitest";
import { isDocumentVerificationDevBypassEnabled } from "../devBypass";

describe("document verification development bypass", () => {
  it("requires both development mode and an explicit true flag", () => {
    expect(isDocumentVerificationDevBypassEnabled({ DEV: true, VITE_SKIP_DOCUMENT_VERIFICATION: "true" })).toBe(true);
    expect(isDocumentVerificationDevBypassEnabled({ DEV: false, VITE_SKIP_DOCUMENT_VERIFICATION: "true" })).toBe(false);
    expect(isDocumentVerificationDevBypassEnabled({ DEV: true, VITE_SKIP_DOCUMENT_VERIFICATION: "false" })).toBe(false);
    expect(isDocumentVerificationDevBypassEnabled({ DEV: true })).toBe(false);
  });
});
