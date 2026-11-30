import { createAsyncThunk } from "@reduxjs/toolkit";
import { aurix } from "@/lib/aurix-store";
import {
  buildTeamScope,
  managerDashboardApi,
} from "@/services/managerDashboardApi";
import { managerDashboardDomainUpdated } from "./managerDashboardActions";
import type { RootState } from "@/redux/store";
import type {
  ApprovalCategory,
  AuthorizedTeamMember,
  ManagerDashboardFilters,
  ManagerDashboardState,
} from "./managerDashboardTypes";

export function buildManagerScopeKey(): string {
  const user = aurix.get().user;
  if (!user) return "anon";
  return `${user.companyId || "default"}:${user.id || "0"}:${user.role || "manager"}`;
}

export function buildManagerFiltersKey(filters: ManagerDashboardFilters): string {
  return `${filters.preset}:${filters.startDate}:${filters.endDate}:${filters.team}`;
}

export const fetchManagerDashboardOverview = createAsyncThunk<
  {
    refreshedAt: string;
    scopeKey: string;
    filtersKey: string;
  },
  { force?: boolean } | undefined,
  { state: RootState; rejectValue: string }
>(
  "managerDashboard/fetchOverview",
  async (_arg, { getState, dispatch }) => {
    const state = getState().managerDashboard as ManagerDashboardState;
    const filters = state.filters;
    const scopeKey = buildManagerScopeKey();
    const filtersKey = buildManagerFiltersKey(filters);
    const sessionUser = aurix.get().user;
    const sessionCompany = aurix.get().company;
    const userRole = sessionUser?.role ?? null;

    // 1. Fetch manager profile, aggregate dashboard metrics, and authorized direct reports first
    const [profileRes, summaryRes, teamRes] = await Promise.allSettled([
      managerDashboardApi.fetchProfile({
        id: sessionUser?.id || "",
        name: sessionUser?.fullName || "Manager",
        email: sessionUser?.email || "",
        companyName: sessionCompany?.name || sessionUser?.companyName || "OFC360",
      }),
      managerDashboardApi.fetchSummary(filters),
      managerDashboardApi.fetchAuthorizedTeam(),
    ]);

    dispatch(
      managerDashboardDomainUpdated({
        domain: "profile",
        value:
          profileRes.status === "fulfilled"
            ? { status: "succeeded", data: profileRes.value, error: null }
            : {
                status: "error",
                data: null,
                error: (profileRes.reason as Error)?.message || "Failed to load manager profile",
              },
      }),
    );

    dispatch(
      managerDashboardDomainUpdated({
        domain: "summary",
        value:
          summaryRes.status === "fulfilled"
            ? { status: "succeeded", data: summaryRes.value, error: null }
            : {
                status: "error",
                data: null,
                error: (summaryRes.reason as Error)?.message || "Failed to load summary metrics",
              },
      }),
    );

    const teamMembers: AuthorizedTeamMember[] =
      teamRes.status === "fulfilled" ? teamRes.value : [];

    dispatch(
      managerDashboardDomainUpdated({
        domain: "team",
        value:
          teamRes.status === "fulfilled"
            ? { status: "succeeded", data: teamMembers, error: null }
            : {
                status: "error",
                data: [],
                error: (teamRes.reason as Error)?.message || "Failed to load authorized team roster",
              },
      }),
    );

    // Explicitly mark tasks as unavailable because OpenAPI has 0 task endpoints
    dispatch(
      managerDashboardDomainUpdated({
        domain: "tasks",
        value: {
          status: "unavailable",
          data: null,
          error: null,
          missingNotice: {
            domain: "Tasks & Assignments",
            reason: "Task endpoints are not defined in backend OpenAPI specification.",
            expectedEndpoints: [
              "GET /api/v1/manager/tasks",
              "POST /api/v1/manager/tasks",
              "PATCH /api/v1/manager/tasks/{id}",
            ],
          },
        },
      }),
    );

    const scope = buildTeamScope(teamMembers, filters.team);

    // 2. Fetch shared pending queues once so Approvals, Timesheets, and Leaves do not duplicate requests
    const sharedPending = await managerDashboardApi.fetchSharedPendingSources(filters);

    // 3. Batch primary operational widgets first, then secondary widgets to avoid rate-limit bursts
    const [
      attendanceRes,
      approvalsRes,
      timesheetsRes,
      leavesRes,
    ] = await Promise.allSettled([
      managerDashboardApi.fetchTeamAttendance(filters, scope),
      managerDashboardApi.fetchApprovals(scope, {
        role: userRole,
        pendingLeavesResult: sharedPending.pendingLeavesResult,
        pendingTimesheetsResult: sharedPending.pendingTimesheetsResult,
      }),
      managerDashboardApi.fetchTimesheets(filters, scope, {
        pendingTimesheetsResult: sharedPending.pendingTimesheetsResult,
      }),
      managerDashboardApi.fetchLeaves(filters, scope, {
        role: userRole,
        pendingLeavesResult: sharedPending.pendingLeavesResult,
      }),
    ]);

    const [
      performanceRes,
      rosterRes,
      lifecycleRes,
      calendarRes,
      notificationsRes,
      activityRes,
    ] = await Promise.allSettled([
      managerDashboardApi.fetchPerformance(filters, scope),
      managerDashboardApi.fetchRoster(teamMembers, filters, scope),
      managerDashboardApi.fetchLifecycle(teamMembers, scope, { role: userRole }),
      managerDashboardApi.fetchCalendarEvents(scope),
      managerDashboardApi.fetchNotifications(),
      managerDashboardApi.fetchRecentActivity(scope, { role: userRole }),
    ]);

    dispatch(
      managerDashboardDomainUpdated({
        domain: "attendance",
        value:
          attendanceRes.status === "fulfilled"
            ? { status: "succeeded", data: attendanceRes.value, error: null }
            : {
                status: "error",
                data: null,
                error: (attendanceRes.reason as Error)?.message || "Unable to load team attendance",
              },
      }),
    );

    dispatch(
      managerDashboardDomainUpdated({
        domain: "approvals",
        value:
          approvalsRes.status === "fulfilled"
            ? { status: "succeeded", data: approvalsRes.value, error: null }
            : {
                status: "error",
                data: { items: [], unsupportedCategories: [] },
                error: (approvalsRes.reason as Error)?.message || "Unable to load approvals",
              },
      }),
    );

    dispatch(
      managerDashboardDomainUpdated({
        domain: "timesheets",
        value:
          timesheetsRes.status === "fulfilled"
            ? { status: "succeeded", data: timesheetsRes.value, error: null }
            : {
                status: "error",
                data: null,
                error: (timesheetsRes.reason as Error)?.message || "Unable to load timesheets",
              },
      }),
    );

    dispatch(
      managerDashboardDomainUpdated({
        domain: "performance",
        value:
          performanceRes.status === "fulfilled"
            ? { status: "succeeded", data: performanceRes.value, error: null }
            : {
                status: "error",
                data: null,
                error: (performanceRes.reason as Error)?.message || "Unable to load team performance",
              },
      }),
    );

    dispatch(
      managerDashboardDomainUpdated({
        domain: "leaves",
        value:
          leavesRes.status === "fulfilled"
            ? { status: "succeeded", data: leavesRes.value, error: null }
            : {
                status: "error",
                data: null,
                error: (leavesRes.reason as Error)?.message || "Unable to load team leaves",
              },
      }),
    );

    dispatch(
      managerDashboardDomainUpdated({
        domain: "roster",
        value:
          rosterRes.status === "fulfilled"
            ? { status: "succeeded", data: rosterRes.value, error: null }
            : {
                status: "error",
                data: null,
                error: (rosterRes.reason as Error)?.message || "Unable to load roster overview",
              },
      }),
    );

    dispatch(
      managerDashboardDomainUpdated({
        domain: "lifecycle",
        value:
          lifecycleRes.status === "fulfilled"
            ? { status: "succeeded", data: lifecycleRes.value, error: null }
            : {
                status: "error",
                data: null,
                error: (lifecycleRes.reason as Error)?.message || "Unable to load lifecycle data",
              },
      }),
    );

    dispatch(
      managerDashboardDomainUpdated({
        domain: "calendar",
        value:
          calendarRes.status === "fulfilled"
            ? { status: "succeeded", data: calendarRes.value, error: null }
            : {
                status: "error",
                data: [],
                error: (calendarRes.reason as Error)?.message || "Unable to load calendar events",
              },
      }),
    );

    dispatch(
      managerDashboardDomainUpdated({
        domain: "notifications",
        value:
          notificationsRes.status === "fulfilled"
            ? { status: "succeeded", data: notificationsRes.value, error: null }
            : {
                status: "error",
                data: [],
                error: (notificationsRes.reason as Error)?.message || "Unable to load notifications",
              },
      }),
    );

    dispatch(
      managerDashboardDomainUpdated({
        domain: "activity",
        value:
          activityRes.status === "fulfilled"
            ? { status: "succeeded", data: activityRes.value, error: null }
            : {
                status: "error",
                data: [],
                error: (activityRes.reason as Error)?.message || "Unable to load team activity",
              },
      }),
    );

    return {
      refreshedAt: new Date().toISOString(),
      scopeKey,
      filtersKey,
    };
  },
  {
    condition: (arg, { getState }) => {
      const state = getState().managerDashboard as ManagerDashboardState | undefined;
      if (!state) return true;
      if (state.isRefreshing) return false;
      if (arg?.force) return true;
      const currentScopeKey = buildManagerScopeKey();
      const currentFiltersKey = buildManagerFiltersKey(state.filters);
      if (
        state.scopeKey === currentScopeKey &&
        state.lastFiltersKey === currentFiltersKey &&
        state.team.status === "succeeded" &&
        state.lastRefreshedAt
      ) {
        const elapsedMs = Date.now() - new Date(state.lastRefreshedAt).getTime();
        if (!Number.isNaN(elapsedMs) && elapsedMs < 15_000) {
          return false;
        }
      }
      return true;
    },
  },
);

export const reviewManagerApproval = createAsyncThunk<
  { id: string; category: ApprovalCategory },
  {
    id: string;
    category: ApprovalCategory;
    decision: "APPROVED" | "REJECTED";
    remarks?: string;
  },
  { state: RootState; rejectValue: string }
>(
  "managerDashboard/reviewApproval",
  async (payload, { dispatch, rejectWithValue }) => {
    try {
      await managerDashboardApi.reviewApprovalItem(payload);
      await dispatch(fetchManagerDashboardOverview({ force: true }));
      return { id: payload.id, category: payload.category };
    } catch (err: any) {
      return rejectWithValue(err?.message || "Failed to review request");
    }
  },
  {
    condition: (payload, { getState }) => {
      const state = getState().managerDashboard as ManagerDashboardState | undefined;
      return !state?.activeReviewIds.includes(payload.id);
    },
  },
);

export const completeTeamExitKnowledgeTransfer = createAsyncThunk<
  string,
  string,
  { state: RootState; rejectValue: string }
>("managerDashboard/completeExitKT", async (exitId, { dispatch, rejectWithValue }) => {
  try {
    await managerDashboardApi.completeKnowledgeTransfer(exitId);
    await dispatch(fetchManagerDashboardOverview({ force: true }));
    return exitId;
  } catch (err: any) {
    return rejectWithValue(err?.message || "Failed to complete knowledge transfer");
  }
});

export const markManagerNotificationReadThunk = createAsyncThunk<
  string,
  string,
  { rejectValue: string }
>("managerDashboard/markNotificationRead", async (id, { rejectWithValue }) => {
  try {
    await managerDashboardApi.markNotificationRead(id);
    return id;
  } catch (err: any) {
    return rejectWithValue(err?.message || "Failed to mark notification read");
  }
});

export const archiveManagerNotificationThunk = createAsyncThunk<
  string,
  string,
  { rejectValue: string }
>("managerDashboard/archiveNotification", async (id, { rejectWithValue }) => {
  try {
    await managerDashboardApi.archiveNotification(id);
    return id;
  } catch (err: any) {
    return rejectWithValue(err?.message || "Failed to dismiss notification");
  }
});
