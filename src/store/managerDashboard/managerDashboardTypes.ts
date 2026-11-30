export type DateRangePreset = "today" | "week" | "month" | "last_month" | "custom";

export interface ManagerDashboardFilters {
  preset: DateRangePreset;
  startDate: string;
  endDate: string;
  team: string; // "all" or department/sub-team name from authorized team
}

export type DomainStatus = "idle" | "loading" | "succeeded" | "error" | "unavailable";

export interface MissingApiNotice {
  domain: string;
  reason: string;
  expectedEndpoints: string[];
}

export interface ManagerProfileSummary {
  id: string;
  name: string;
  email: string;
  designation: string;
  department: string;
  teamName: string;
  companyName: string;
}

export interface ManagerSummaryMetrics {
  directReportsCount: number | null;
  teamAttendanceRate: number | null;
  pendingLeaveApprovals: number | null;
  upcomingReviews: number | null;
  teamProductivityScore: number | null;
}

export interface AuthorizedTeamMember {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  designation: string;
  department: string;
  status: string;
  avatarUrl?: string;
  shiftName?: string;
  location?: string;
  joiningDate?: string;
  managerId?: string;
}

export type TeamAttendanceStatus =
  | "present"
  | "late"
  | "absent"
  | "on_leave"
  | "half_day"
  | "wfh"
  | "early_checkout"
  | "not_checked_in";

export interface TeamAttendanceRow {
  id: string;
  employeeId: string;
  employeeCode: string;
  name: string;
  designation: string;
  department: string;
  avatarUrl?: string;
  shiftName: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  workingHours: number | null;
  status: TeamAttendanceStatus;
  isLate: boolean;
  isEarlyCheckout: boolean;
}

export interface AttendanceTrendPoint {
  label: string;
  date: string;
  present: number;
  absent: number;
  late: number;
  onLeave: number;
}

export interface AttendanceDistributionSlice {
  name: string;
  key: TeamAttendanceStatus | "other";
  value: number;
  color: string;
}

export interface TeamAttendanceOverviewData {
  totalScheduled: number;
  present: number;
  absent: number;
  onLeave: number;
  late: number;
  earlyCheckout: number;
  notCheckedIn: number;
  wfh: number;
  avgWorkingHours: number | null;
  attendancePercentage: number | null;
  distribution: AttendanceDistributionSlice[];
  weeklyTrend: AttendanceTrendPoint[];
  records: TeamAttendanceRow[];
}

export type ApprovalCategory =
  | "leave"
  | "timesheet"
  | "exit"
  | "regularization"
  | "travel";

export interface ManagerApprovalItem {
  id: string;
  category: ApprovalCategory;
  employeeId: string;
  employeeName: string;
  department: string;
  requestDate: string;
  title: string;
  details: string;
  pendingDays: number | null;
  status: string;
  canApproveReject: boolean;
  unsupportedActionNote?: string;
  actionHref: string;
}

export interface ManagerTimesheetItem {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  weekRange: string;
  totalHours: number;
  status: "pending" | "approved" | "rejected" | "draft" | "submitted";
  submittedAt: string;
  entriesCount: number;
}

export interface TeamTimesheetsOverviewData {
  pending: ManagerTimesheetItem[];
  history: ManagerTimesheetItem[];
  totalHoursLogged: number;
  submittedCount: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  projectHoursChart: Array<{ name: string; hours: number }>;
}

export interface TeamPerformanceGoalItem {
  id: string;
  title: string;
  ownerName: string;
  employeeId: string;
  department: string;
  progress: number;
  status: string;
  dueDate: string;
}

export interface TeamPerformanceReviewItem {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  cycle: string;
  status: string;
  rating: number | null;
  dueDate: string;
}

export interface TeamPerformanceOverviewData {
  avgCompletionRate: number | null;
  avgRating: number | null;
  reviewsPendingCount: number;
  reviewsCompletedCount: number;
  reviewsOverdueCount: number;
  goals: TeamPerformanceGoalItem[];
  reviews: TeamPerformanceReviewItem[];
  statusDistribution: Array<{ name: string; value: number }>;
  performersWithRatings: Array<{
    employeeId: string;
    name: string;
    designation: string;
    rating: number;
  }>;
}

export interface TeamLeaveItem {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  status: string;
}

export interface TeamLeavesOverviewData {
  onLeaveTodayCount: number;
  upcomingLeavesCount: number;
  pendingCount: number;
  pendingRequests: TeamLeaveItem[];
  upcomingAndActive: TeamLeaveItem[];
  conflicts: Array<{ id: string; message: string; severity: string }>;
  typeDistribution: Array<{ name: string; count: number }>;
  trendSeries: Array<{ label: string; count: number }>;
}

export interface TeamShiftAssignmentItem {
  employeeId: string;
  employeeName: string;
  department: string;
  shiftName: string;
  status: string;
}

export interface ShiftViolationItem {
  id: string;
  employeeName: string;
  description: string;
  date: string;
  severity: string;
}

export interface TeamRosterOverviewData {
  assignedShifts: TeamShiftAssignmentItem[];
  shiftDistribution: Array<{ shiftName: string; count: number }>;
  violations: ShiftViolationItem[];
  missingEndpointsNote: string;
}

export interface TeamOnboardingItem {
  employeeId: string;
  name: string;
  designation: string;
  department: string;
  joiningDate: string;
  status: string;
  completionPercentage: number | null;
}

export interface TeamExitItem {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  resignationDate: string;
  lastWorkingDay: string;
  stage: string;
  managerApprovalStatus: string;
  ktCompleted: boolean;
}

export interface TeamLifecycleOverviewData {
  newJoiners: TeamOnboardingItem[];
  activeExits: TeamExitItem[];
  pendingExitApprovalsCount: number;
}

export interface TeamCalendarEventItem {
  id: string;
  title: string;
  date: string;
  category: "holiday" | "meeting" | "birthday" | "anniversary" | "event" | "leave";
  subtitle: string;
}

export interface ManagerNotificationItem {
  id: string;
  title: string;
  body: string;
  category: string;
  priority: string;
  read: boolean;
  createdAt: string;
}

export interface SmartAlertItem {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  description: string;
  href: string;
  count?: number;
}

export interface TeamActivityItem {
  id: string;
  actor: string;
  action: string;
  target: string;
  timestamp: string;
  category: string;
}

export interface DomainState<T> {
  status: DomainStatus;
  data: T;
  error: string | null;
  missingNotice?: MissingApiNotice | null;
}

export interface ManagerDashboardState {
  scopeKey: string | null;
  lastFiltersKey: string | null;
  filters: ManagerDashboardFilters;
  lastRefreshedAt: string | null;
  isRefreshing: boolean;
  activeReviewIds: string[];
  profile: DomainState<ManagerProfileSummary | null>;
  summary: DomainState<ManagerSummaryMetrics | null>;
  team: DomainState<AuthorizedTeamMember[]>;
  attendance: DomainState<TeamAttendanceOverviewData | null>;
  approvals: DomainState<{
    items: ManagerApprovalItem[];
    unsupportedCategories: string[];
  }>;
  tasks: DomainState<null>;
  timesheets: DomainState<TeamTimesheetsOverviewData | null>;
  performance: DomainState<TeamPerformanceOverviewData | null>;
  leaves: DomainState<TeamLeavesOverviewData | null>;
  roster: DomainState<TeamRosterOverviewData | null>;
  lifecycle: DomainState<TeamLifecycleOverviewData | null>;
  calendar: DomainState<TeamCalendarEventItem[]>;
  notifications: DomainState<ManagerNotificationItem[]>;
  activity: DomainState<TeamActivityItem[]>;
}
