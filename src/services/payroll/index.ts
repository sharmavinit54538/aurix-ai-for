// ── Barrel Export for Payroll Services ────────────────────────────────

// Types
export * from "./types";

// Errors
export * from "./errors";

// Utils
export * from "./utils";

// Normalizers
export * from "./normalizers";

// API Modules
export * from "./periodsApi";
export * from "./dashboardApi";
export * from "./runsApi";
export * from "./previewApi";
export * from "./validationApi";
export * from "./reviewApi";
export * from "./finalizationApi";
export * from "./payslipsApi";

// Default export consolidated onto canonical @/services/payrollApi implementation
import { payrollApi } from "@/services/payrollApi";

export { payrollApi };
export default payrollApi;