import { createSelector } from "@reduxjs/toolkit";
import type { RootState } from "@/redux/store";
import type {
  ManagerDashboardState,
  SmartAlertItem,
} from "./managerDashboardTypes";

export const selectManagerDashboardState = (state: RootState): ManagerDashboardState =>
  state.managerDashboard;

export const selectManagerFilters = (state: RootState) =>
  state.managerDashboard.filters;

export const selectManagerAuthorizedDepartments = createSelector(
  [(state: RootState) => state.managerDashboard.team.data],
  (members) => {
    const depts = new Set<string>();
    for (const m of members) {
      if (m.department && m.department.trim()) {
        depts.add(m.department.trim());
      }
    }
    return Array.from(depts).sort((a, b) => a.localeCompare(b));
  },
);

export interface ManagerPrimaryKpiCardModel {
  id:
    | "total_team"
    | "present_today"
    | "absent_today"
    | "on_leave"
    | "late_check_ins"
    | "pending_approvals"
    | "open_tasks"
    | "overdue_tasks";
  title: string;
  value: number | null;
  valueText: string;
  description: string;
  trendText: string | null;
  trendDirection: "up" | "down" | "neutral";
  status: "idle" | "loading" | "succeeded" | "error" | "unavailable";
  errorMessage?: string | null;
  href: string;
  tone: "primary" | "success" | "danger" | "warning" | "info";
}

export const selectManagerPrimaryKpis = createSelector(
  [selectManagerDashboardState],
  (dash): ManagerPrimaryKpiCardModel[] => {
    const teamMembers = dash.team.data;
    const activeTeamMembers =
      dash.filters.team !== "all"
        ? teamMembers.filter((m) => m.department === dash.filters.team)
        : teamMembers;

    const activeCount = activeTeamMembers.filter(
      (m) => m.status === "active" || m.status === "confirmed" || m.status === "probation" || !m.status,
    ).length;

    const totalTeamValue =
      dash.filters.team === "all" &&
      dash.summary.status === "succeeded" &&
      dash.summary.data?.directReportsCount !== null &&
      dash.summary.data?.directReportsCount !== undefined
        ? dash.summary.data.directReportsCount
        : dash.team.status === "succeeded"
          ? activeCount || activeTeamMembers.length
          : null;

    const att = dash.attendance.data;
    const attStatus = dash.attendance.status;
    const attErr = dash.attendance.error;

    const trendPoints = att?.weeklyTrend ?? [];
    let attendanceRateTrend: string | null = null;
    let attendanceTrendDir: "up" | "down" | "neutral" = "neutral";
    if (trendPoints.length >= 2) {
      const prev = trendPoints[trendPoints.length - 2];
      const curr = trendPoints[trendPoints.length - 1];
      const diff = curr.present - prev.present;
      if (diff > 0) {
        attendanceRateTrend = `+${diff} vs prev`;
        attendanceTrendDir = "up";
      } else if (diff < 0) {
        attendanceRateTrend = `${diff} vs prev`;
        attendanceTrendDir = "down";
      }
    }

    const leavesData = dash.leaves.data;
    const onLeaveValue =
      attStatus === "succeeded" && att
        ? att.onLeave
        : dash.leaves.status === "succeeded" && leavesData
          ? leavesData.onLeaveTodayCount
          : null;

    const approvalsCount =
      dash.approvals.status === "succeeded"
        ? dash.approvals.data.items.length
        : dash.summary.status === "succeeded" &&
            dash.summary.data?.pendingLeaveApprovals !== null &&
            dash.summary.data?.pendingLeaveApprovals !== undefined
          ? dash.summary.data.pendingLeaveApprovals
          : null;

    const tasksUnavailable = dash.tasks.status === "unavailable";

    return [
      {
        id: "total_team",
        title: "Total Team Members",
        value: totalTeamValue,
        valueText: totalTeamValue !== null ? String(totalTeamValue) : "—",
        description:
          dash.filters.team === "all"
            ? "Active reporting employees"
            : `${dash.filters.team} team members`,
        trendText: null,
        trendDirection: "neutral",
        status:
          dash.team.status === "succeeded" || dash.summary.status === "succeeded"
            ? "succeeded"
            : dash.team.status === "error" && dash.summary.status === "error"
              ? "error"
              : dash.team.status,
        errorMessage: dash.team.error || dash.summary.error,
        href: "/dashboard/manager/team",
        tone: "primary",
      },
      {
        id: "present_today",
        title: "Present Today",
        value: attStatus === "succeeded" && att ? att.present : null,
        valueText: attStatus === "succeeded" && att ? String(att.present) : "—",
        description:
          att?.attendancePercentage !== null && att?.attendancePercentage !== undefined
            ? `${att.attendancePercentage}% attendance rate today`
            : "Employees marked present today",
        trendText: attendanceRateTrend,
        trendDirection: attendanceTrendDir,
        status: attStatus,
        errorMessage: attErr,
        href: "/dashboard/manager/attendance?status=present",
        tone: "success",
      },
      {
        id: "absent_today",
        title: "Absent Today",
        value: attStatus === "succeeded" && att ? att.absent : null,
        valueText: attStatus === "succeeded" && att ? String(att.absent) : "—",
        description:
          att && att.notCheckedIn > 0
            ? `${att.notCheckedIn} not checked in (pre-cutoff)`
            : "Scheduled employees marked absent",
        trendText: null,
        trendDirection: "neutral",
        status: attStatus,
        errorMessage: attErr,
        href: "/dashboard/manager/attendance?status=absent",
        tone: "danger",
      },
      {
        id: "on_leave",
        title: "On Leave",
        value: onLeaveValue,
        valueText: onLeaveValue !== null ? String(onLeaveValue) : "—",
        description: "Employees on approved leave today",
        trendText: null,
        trendDirection: "neutral",
        status:
          attStatus === "succeeded" || dash.leaves.status === "succeeded"
            ? "succeeded"
            : attStatus,
        errorMessage: attErr || dash.leaves.error,
        href: "/dashboard/manager/leaves?status=approved",
        tone: "info",
      },
      {
        id: "late_check_ins",
        title: "Late Check-ins",
        value: attStatus === "succeeded" && att ? att.late : null,
        valueText: attStatus === "succeeded" && att ? String(att.late) : "—",
        description: "Checked in after shift grace window",
        trendText: null,
        trendDirection: "neutral",
        status: attStatus,
        errorMessage: attErr,
        href: "/dashboard/manager/attendance?status=late",
        tone: "warning",
      },
      {
        id: "pending_approvals",
        title: "Pending Approvals",
        value: approvalsCount,
        valueText: approvalsCount !== null ? String(approvalsCount) : "—",
        description: "Leave, timesheet & exit requests",
        trendText: null,
        trendDirection: "neutral",
        status: dash.approvals.status,
        errorMessage: dash.approvals.error,
        href: "/dashboard/manager/approvals",
        tone: "warning",
      },
      {
        id: "open_tasks",
        title: "Open Tasks",
        value: null,
        valueText: tasksUnavailable ? "No API" : "—",
        description: tasksUnavailable
          ? "Tasks endpoint missing in backend OpenAPI"
          : "Active incomplete team tasks",
        trendText: null,
        trendDirection: "neutral",
        status: dash.tasks.status,
        errorMessage: dash.tasks.missingNotice?.reason || null,
        href: "/dashboard/manager/tasks",
        tone: "info",
      },
      {
        id: "overdue_tasks",
        title: "Overdue Tasks",
        value: null,
        valueText: tasksUnavailable ? "No API" : "—",
        description: tasksUnavailable
          ? "Tasks endpoint missing in backend OpenAPI"
          : "Incomplete tasks past deadline",
        trendText: null,
        trendDirection: "neutral",
        status: dash.tasks.status,
        errorMessage: dash.tasks.missingNotice?.reason || null,
        href: "/dashboard/manager/tasks?filter=overdue",
        tone: "danger",
      },
    ];
  },
);

export const selectManagerSmartAlerts = createSelector(
  [selectManagerDashboardState],
  (dash): SmartAlertItem[] => {
    const alerts: SmartAlertItem[] = [];

    const pendingLeaves = dash.leaves.data?.pendingCount ?? 0;
    if (pendingLeaves > 0) {
      alerts.push({
        id: "alert-pending-leaves",
        severity: pendingLeaves >= 3 ? "warning" : "info",
        title: `${pendingLeaves} Leave Request${pendingLeaves > 1 ? "s" : ""} Awaiting Review`,
        description: "Review team leave applications to maintain shift coverage.",
        href: "/dashboard/manager/leaves",
        count: pendingLeaves,
      });
    }

    const pendingTimesheets = dash.timesheets.data?.pendingCount ?? 0;
    if (pendingTimesheets > 0) {
      alerts.push({
        id: "alert-pending-timesheets",
        severity: "warning",
        title: `${pendingTimesheets} Timesheet${pendingTimesheets > 1 ? "s" : ""} Pending Approval`,
        description: "Submitted weekly timesheets require manager sign-off.",
        href: "/dashboard/manager/timesheets",
        count: pendingTimesheets,
      });
    }

    const pendingExits = dash.lifecycle.data?.pendingExitApprovalsCount ?? 0;
    if (pendingExits > 0) {
      alerts.push({
        id: "alert-pending-exits",
        severity: "critical",
        title: `${pendingExits} Exit Request${pendingExits > 1 ? "s" : ""} Need Sign-off`,
        description: "Manager approval or KT completion pending for offboarding team member.",
        href: "/dashboard/manager/offboarding",
        count: pendingExits,
      });
    }

    const lateCount = dash.attendance.data?.late ?? 0;
    if (lateCount > 0) {
      alerts.push({
        id: "alert-late-checkins",
        severity: lateCount >= 3 ? "warning" : "info",
        title: `${lateCount} Late Check-in${lateCount > 1 ? "s" : ""} Today`,
        description: "Employees checked in past shift grace time today.",
        href: "/dashboard/manager/attendance",
        count: lateCount,
      });
    }

    for (const conflict of dash.leaves.data?.conflicts ?? []) {
      alerts.push({
        id: `alert-conflict-${conflict.id}`,
        severity: conflict.severity === "critical" ? "critical" : "warning",
        title: "Leave Overlap Alert",
        description: conflict.message,
        href: "/dashboard/manager/leaves",
      });
    }

    for (const violation of dash.roster.data?.violations ?? []) {
      alerts.push({
        id: `alert-shift-${violation.id}`,
        severity: violation.severity === "critical" ? "critical" : "warning",
        title: `Shift Exception: ${violation.employeeName}`,
        description: violation.description,
        href: "/dashboard/manager/roster",
      });
    }

    for (const n of dash.notifications.data) {
      if (!n.read && (n.priority === "urgent" || n.priority === "high")) {
        alerts.push({
          id: `alert-notif-${n.id}`,
          severity: n.priority === "urgent" ? "critical" : "warning",
          title: n.title,
          description: n.body || "Action required",
          href: "/dashboard/manager/approvals",
        });
      }
    }

    return alerts;
  },
);
