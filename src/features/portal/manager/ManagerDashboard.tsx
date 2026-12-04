import { useCallback, useEffect } from "react";
import { toast } from "sonner";
import { useAurix } from "@/lib/aurix-store";
import { LatestAnnouncementsWidget } from "@/features/announcements/components/LatestAnnouncementsWidget";
import { useAuthReady } from "@/lib/auth-bootstrap";
import { useAppDispatch, useAppSelector } from "@/redux/hooks";
import {
  selectManagerDashboardState,
  selectManagerPrimaryKpis,
  selectManagerSmartAlerts,
} from "@/store/managerDashboard/managerDashboardSelectors";
import { syncScopeKey } from "@/store/managerDashboard/managerDashboardSlice";
import {
  archiveManagerNotificationThunk,
  buildManagerScopeKey,
  completeTeamExitKnowledgeTransfer,
  fetchManagerDashboardOverview,
  markManagerNotificationReadThunk,
  reviewManagerApproval,
} from "@/store/managerDashboard/managerDashboardThunks";
import type { ApprovalCategory } from "@/store/managerDashboard/managerDashboardTypes";
import { ManagerAlertsActivityAndActionsRows } from "./components/ManagerAlertsActivityAndActionsRows";
import { ManagerApprovalAndTasksRow } from "./components/ManagerApprovalAndTasksRow";
import { ManagerAttendanceWidget } from "./components/ManagerAttendanceWidget";
import { WidgetErrorBoundary } from "./components/ManagerDashboardShared";
import { ManagerKpiGrid } from "./components/ManagerKpiGrid";
import { ManagerLeavesAndRosterRow } from "./components/ManagerLeavesAndRosterRow";
import { ManagerLifecycleAndCalendarRow } from "./components/ManagerLifecycleAndCalendarRow";
import { ManagerPerformanceAndTimesheetsRow } from "./components/ManagerPerformanceAndTimesheetsRow";

export function ManagerDashboard() {
  const dispatch = useAppDispatch();
  const ws = useAurix();
  const authReady = useAuthReady();
  const dash = useAppSelector(selectManagerDashboardState);
  const kpiCards = useAppSelector(selectManagerPrimaryKpis);
  const smartAlerts = useAppSelector(selectManagerSmartAlerts);

  const currentScopeKey = buildManagerScopeKey();
  const hasUser = Boolean(ws.user) && !ws.isRestoring;
  const startDate = dash.filters.startDate;
  const endDate = dash.filters.endDate;
  const teamFilter = dash.filters.team;

  useEffect(() => {
    if (!authReady || !hasUser) return;
    dispatch(syncScopeKey(currentScopeKey));
    void dispatch(fetchManagerDashboardOverview());
  }, [
    dispatch,
    authReady,
    hasUser,
    startDate,
    endDate,
    teamFilter,
    currentScopeKey,
  ]);

  const handleRefresh = useCallback(() => {
    void dispatch(fetchManagerDashboardOverview({ force: true }));
  }, [dispatch]);

  const handleReviewApproval = useCallback(
    async (params: {
      id: string;
      category: ApprovalCategory;
      decision: "APPROVED" | "REJECTED";
      remarks?: string;
    }) => {
      const action = await dispatch(reviewManagerApproval(params));
      if (reviewManagerApproval.fulfilled.match(action)) {
        toast.success(
          params.decision === "APPROVED"
            ? "Request approved successfully"
            : "Request rejected successfully",
        );
      } else {
        toast.error(action.payload || "Failed to review request");
      }
    },
    [dispatch],
  );

  const handleCompleteKT = useCallback(
    async (exitId: string) => {
      const action = await dispatch(completeTeamExitKnowledgeTransfer(exitId));
      if (completeTeamExitKnowledgeTransfer.fulfilled.match(action)) {
        toast.success("Knowledge transfer marked as complete");
      } else {
        toast.error(action.payload || "Failed to complete knowledge transfer");
      }
    },
    [dispatch],
  );

  const handleMarkNotificationRead = useCallback(
    (id: string) => {
      void dispatch(markManagerNotificationReadThunk(id));
    },
    [dispatch],
  );

  const handleDismissNotification = useCallback(
    (id: string) => {
      void dispatch(archiveManagerNotificationThunk(id));
    },
    [dispatch],
  );

  const isInitialLoading =
    dash.isRefreshing &&
    dash.team.status === "loading" &&
    dash.attendance.status === "loading";

  return (
    <div className="space-y-6 pb-8">
      {/* Primary KPI Cards */}
      <WidgetErrorBoundary name="Primary KPI Cards">
        <ManagerKpiGrid cards={kpiCards} loading={isInitialLoading} />
      </WidgetErrorBoundary>

      {/* Team Attendance Overview */}
      <WidgetErrorBoundary name="Team Attendance Overview">
        <ManagerAttendanceWidget
          domain={dash.attendance}
          onRetry={handleRefresh}
          isRetrying={dash.isRefreshing}
        />
      </WidgetErrorBoundary>

      {/* Pending Approvals + Tasks & Assignments */}
      <WidgetErrorBoundary name="Approvals and Tasks Overview">
        <ManagerApprovalAndTasksRow
          approvalsDomain={dash.approvals}
          tasksDomain={dash.tasks}
          activeReviewIds={dash.activeReviewIds}
          onReviewApproval={handleReviewApproval}
          onRetry={handleRefresh}
          isRetrying={dash.isRefreshing}
        />
      </WidgetErrorBoundary>

      {/* Team Performance + Timesheets Overview */}
      <WidgetErrorBoundary name="Performance and Timesheets Overview">
        <ManagerPerformanceAndTimesheetsRow
          performanceDomain={dash.performance}
          timesheetsDomain={dash.timesheets}
          activeReviewIds={dash.activeReviewIds}
          onReviewTimesheet={handleReviewApproval}
          onRetry={handleRefresh}
          isRetrying={dash.isRefreshing}
        />
      </WidgetErrorBoundary>

      {/* Team Leaves + Roster Management Overview */}
      <WidgetErrorBoundary name="Leaves and Roster Overview">
        <ManagerLeavesAndRosterRow
          leavesDomain={dash.leaves}
          rosterDomain={dash.roster}
          onRetry={handleRefresh}
          isRetrying={dash.isRefreshing}
        />
      </WidgetErrorBoundary>

      {/* Employee Lifecycle + Upcoming Events & Calendar */}
      <WidgetErrorBoundary name="Lifecycle and Calendar Overview">
        <ManagerLifecycleAndCalendarRow
          lifecycleDomain={dash.lifecycle}
          calendarDomain={dash.calendar}
          leavesData={dash.leaves.data}
          activeReviewIds={dash.activeReviewIds}
          onApproveExit={handleReviewApproval}
          onCompleteKT={handleCompleteKT}
          onRetry={handleRefresh}
          isRetrying={dash.isRefreshing}
        />
      </WidgetErrorBoundary>

      {/* Smart Alerts & Notifications, Recent Activity, Quick Actions */}
      <WidgetErrorBoundary name="Alerts, Activity, and Quick Actions">
        <ManagerAlertsActivityAndActionsRows
          alerts={smartAlerts}
          notificationsDomain={dash.notifications}
          activityDomain={dash.activity}
          onMarkNotificationRead={handleMarkNotificationRead}
          onDismissNotification={handleDismissNotification}
          onRetry={handleRefresh}
          isRetrying={dash.isRefreshing}
        />
      </WidgetErrorBoundary>

      <WidgetErrorBoundary name="Latest Announcements">
        <LatestAnnouncementsWidget />
      </WidgetErrorBoundary>
    </div>
  );
}

export default ManagerDashboard;
