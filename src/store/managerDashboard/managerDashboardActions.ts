import { createAction } from "@reduxjs/toolkit";
import type { ManagerDashboardState } from "./managerDashboardTypes";

export type DomainKeys =
  | "profile"
  | "summary"
  | "team"
  | "attendance"
  | "approvals"
  | "tasks"
  | "timesheets"
  | "performance"
  | "leaves"
  | "roster"
  | "lifecycle"
  | "calendar"
  | "notifications"
  | "activity";

export const managerDashboardDomainUpdated = createAction<{
  domain: DomainKeys;
  value: ManagerDashboardState[DomainKeys];
}>("managerDashboard/domainUpdated");
