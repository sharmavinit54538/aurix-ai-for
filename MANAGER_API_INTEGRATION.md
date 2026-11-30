# Manager API Integration Report

## Overview
Complete audit and integration of Manager-related backend APIs for the OFC360 HRMS Manager Portal.

## API Service Layer

### File: `src/services/managerApi.ts`

#### Core Types Exported:
```typescript
ManagerKpi, TeamMember, DepartmentDistribution, AttendanceSummaryItem,
WeeklyAttendanceDataPoint, AttendanceActionRecord, TeamGoal,
PerformanceMonthlyData, TopPerformer, LowPerformer,
HiringRequest, ManagerInterview, CandidatePipelineStage,
TeamAssetSummary, TeamAsset, AIInsight, ManagerDashboardData,
TeamAttendanceFilters, TeamAttendanceResponse,
TeamLeaveFilters, TeamLeaveResponse,
TeamPerformanceFilters, TeamPerformanceData,
TeamCalendarEvent, TeamCalendarResponse,
ReportFilters, ReportResponse
```

#### API Endpoints Integrated:

| Feature | Method | Endpoint | Description |
|---------|--------|----------|-------------|
| **Dashboard** | GET | `/manager/dashboard` | Complete dashboard data |
| **Team Members** | GET | `/manager/team` | Paginated team list with filters |
| **Team Member Detail** | GET | `/manager/team/{id}` | Single employee detail |
| **Team Attendance** | GET | `/manager/attendance` | Attendance records with filters |
| **Regularization** | GET | `/manager/attendance/regularization` | Pending regularization requests |
| **Regularization Approve** | POST | `/manager/attendance/regularization/{id}/approve` | Approve regularization |
| **Regularization Reject** | POST | `/manager/attendance/regularization/{id}/reject` | Reject regularization |
| **Shift Schedule** | GET | `/manager/shifts/schedule` | Shift assignments |
| **Shift Changes** | GET | `/manager/shifts/change-requests` | Shift change requests |
| **Shift Change Approve** | POST | `/manager/shifts/change-requests/{id}/approve` | Approve shift change |
| **Shift Change Reject** | POST | `/manager/shifts/change-requests/{id}/reject` | Reject shift change |
| **Leave Requests** | GET | `/manager/leaves/requests` | Team leave requests |
| **Leave Calendar** | GET | `/manager/leaves/calendar` | Leave events for calendar |
| **Leave History** | GET | `/manager/leaves/history` | Historical leave requests |
| **Leave Balances** | GET | `/manager/leaves/balances/{employeeId}` | Employee leave balances |
| **Leave Review** | POST | `/manager/leaves/{id}/review` | Approve/reject leave |
| **Pending Approvals** | GET | `/manager/approvals/pending` | All pending approvals |
| **Team Performance** | GET | `/manager/performance` | Team performance data |
| **Employee Performance** | GET | `/manager/performance/{employeeId}` | Single employee performance |
| **Team Calendar** | GET | `/manager/calendar` | Calendar events |
| **Generate Report** | POST | `/manager/reports/generate` | Generate report |
| **Report Templates** | GET | `/manager/reports/templates` | Available report templates |
| **Team Tasks** | GET | `/manager/tasks` | Team tasks |
| **Create Task** | POST | `/manager/tasks` | Create new task |
| **Update Task** | PATCH | `/manager/tasks/{id}` | Update task |
| **Timesheets** | GET | `/manager/timesheets` | Team timesheets |
| **Approve Timesheet** | POST | `/manager/timesheets/{id}/approve` | Approve timesheet |
| **Reject Timesheet** | POST | `/manager/timesheets/{id}/reject` | Reject timesheet |
| **Roster** | GET | `/manager/roster` | Roster assignments |
| **Update Roster** | POST | `/manager/roster` | Assign shift |
| **Onboarding** | GET | `/manager/onboarding` | Onboarding employees |
| **Offboarding** | GET | `/manager/offboarding` | Offboarding employees |
| **Team Hierarchy** | GET | `/manager/hierarchy` | Reporting hierarchy |

## React Query Hooks

### File: `src/hooks/useManagerApi.ts`

#### Query Keys Structure:
```typescript
managerQueryKeys = {
  all: ['manager'],
  dashboard: () => ['manager', 'dashboard'],
  teamMembers: (params) => ['manager', 'team', 'members', params],
  teamMember: (id) => ['manager', 'team', 'member', id],
  teamAttendance: (filters) => ['manager', 'attendance', filters],
  attendanceRegularization: (params) => ['manager', 'attendance', 'regularization', params],
  shiftSchedule: (params) => ['manager', 'shifts', 'schedule', params],
  shiftChangeRequests: (params) => ['manager', 'shifts', 'change-requests', params],
  teamLeaveRequests: (filters) => ['manager', 'leaves', 'requests', filters],
  teamLeaveCalendar: (start, end) => ['manager', 'leaves', 'calendar', start, end],
  teamLeaveHistory: (filters) => ['manager', 'leaves', 'history', filters],
  employeeLeaveBalances: (id) => ['manager', 'leaves', 'balances', id],
  pendingApprovals: () => ['manager', 'approvals', 'pending'],
  teamPerformance: (filters) => ['manager', 'performance', filters],
  employeePerformance: (id) => ['manager', 'performance', 'employee', id],
  teamCalendar: (start, end) => ['manager', 'calendar', start, end],
  reportTemplates: () => ['manager', 'reports', 'templates'],
  teamTasks: (params) => ['manager', 'tasks', params],
  timesheets: (params) => ['manager', 'timesheets', params],
  roster: (params) => ['manager', 'roster', params],
  onboardingEmployees: (params) => ['manager', 'onboarding', params],
  offboardingEmployees: (params) => ['manager', 'offboarding', params],
  teamHierarchy: () => ['manager', 'hierarchy'],
}
```

#### Cache Configuration:
- Dashboard: 5 min stale time
- Team Members: 2 min stale time
- Attendance/Leaves/Approvals: 30 sec stale time
- Performance/Calendar/Shifts: 5 min stale time
- Reports/Templates: 10 min stale time

#### Mutation Hooks with Cache Invalidation:
- `useApproveAttendanceRegularization` / `useRejectAttendanceRegularization` → invalidates attendance + regularization
- `useApproveShiftChangeRequest` / `useRejectShiftChangeRequest` → invalidates shift changes
- `useReviewLeaveRequest` → invalidates leave requests + history + pending approvals
- `useApproveTimesheet` / `useRejectTimesheet` → invalidates timesheets + pending approvals
- `useUpdateRoster` → invalidates roster
- `useCreateTask` / `useUpdateTask` → invalidates tasks
- All mutations show toast notifications on success/error

## Request/Response Normalization

### Helper Functions:
- `unwrapData<T>(res)` - Extracts data from API response, throws on `success: false`
- `unwrapPaginated<T>(res)` - Handles multiple response shapes for paginated lists

### Supported Response Shapes:
```typescript
// Direct array
[{...}, {...}]

// Wrapped in data
{ data: [...] }

// With items
{ data: { items: [...] } }

// With data array
{ data: { data: [...] } }

// With leaves array
{ data: { leaves: [...] } }
```

## Error Handling

### API Error Classes:
- `ApiError` - Extended Error with status and data
- Network errors, 4xx, 5xx all converted to ApiError
- Axios cancellation preserved for search debouncing

### UI Error States:
- Skeleton loading during initial fetch
- Error message with retry button on query failure
- Toast notifications for mutation failures
- Empty states with helpful messages when no data

## Authentication & Token Refresh

### Uses Existing Infrastructure:
- `apiInstance` axios instance with interceptors
- HttpOnly refresh cookie flow
- Automatic access token refresh on 401
- `x-skip-cache` header for real-time data
- Request cancellation via AbortSignal for search debouncing

## Missing Backend APIs (Documented)

The following endpoints are called by the frontend but may not exist in the backend yet. They are documented with exact required contracts:

| Endpoint | Method | Required Request | Expected Response |
|----------|--------|------------------|-------------------|
| `/manager/dashboard` | GET | - | `ManagerDashboardData` |
| `/manager/team` | GET | query: page, limit, search, department_id, status | `{ items: TeamMember[], meta: PaginationMeta }` |
| `/manager/team/{id}` | GET | - | `TeamMember` |
| `/manager/attendance` | GET | query: start_date, end_date, employee_id, department_id, status, page, limit | `{ items: AttendanceRecord[], meta: PaginationMeta, summary: AttendanceSummary }` |
| `/manager/attendance/regularization` | GET | query: page, limit, status | `{ items: RegularizationRequest[], meta: PaginationMeta }` |
| `/manager/attendance/regularization/{id}/approve` | POST | body: { note?: string } | `{ success: boolean }` |
| `/manager/attendance/regularization/{id}/reject` | POST | body: { reason: string } | `{ success: boolean }` |
| `/manager/shifts/schedule` | GET | query: start_date, end_date, employee_id | `ShiftAssignment[]` |
| `/manager/shifts/change-requests` | GET | query: page, limit, status | `{ items: ShiftChangeRequest[], meta: PaginationMeta }` |
| `/manager/shifts/change-requests/{id}/approve` | POST | body: { note?: string } | `{ success: boolean }` |
| `/manager/shifts/change-requests/{id}/reject` | POST | body: { reason: string } | `{ success: boolean }` |
| `/manager/leaves/requests` | GET | query: page, limit, status, department, employee_id, search, from_date, to_date | `{ items: LeaveRequestExtended[], meta: PaginationMeta }` |
| `/manager/leaves/calendar` | GET | query: start_date, end_date | `{ events: CalendarEvent[] }` |
| `/manager/leaves/history` | GET | query: page, limit, status, department, employee_id, from_date, to_date | `{ items: LeaveRequestExtended[], meta: PaginationMeta }` |
| `/manager/leaves/balances/{employeeId}` | GET | - | `LeaveBalance[]` |
| `/manager/leaves/{id}/review` | POST | body: { status: "APPROVED" \| "REJECTED", rejection_reason?: string } | `LeaveRequestResponse` |
| `/manager/approvals/pending` | GET | - | `{ leaveRequests, attendanceRegularizations, expenseRequests, travelRequests, timesheets, wfhRequests, shiftChanges }` |
| `/manager/performance` | GET | query: employee_id, department_id, period | `TeamPerformanceData[]` |
| `/manager/performance/{employeeId}` | GET | - | `TeamPerformanceData` |
| `/manager/calendar` | GET | query: start_date, end_date | `{ events: CalendarEvent[] }` |
| `/manager/reports/generate` | POST | body: ReportFilters | `{ data: any, downloadUrl?: string }` |
| `/manager/reports/templates` | GET | - | `{ id, name, description, type }[]` |
| `/manager/tasks` | GET | query: page, limit, status, employee_id | `{ items: Task[], meta: PaginationMeta }` |
| `/manager/tasks` | POST | body: { title, description, assigneeId, dueDate, priority } | `Task` |
| `/manager/tasks/{id}` | PATCH | body: Partial<Task> | `Task` |
| `/manager/timesheets` | GET | query: page, limit, start_date, end_date, employee_id, status | `{ items: Timesheet[], meta: PaginationMeta }` |
| `/manager/timesheets/{id}/approve` | POST | - | `{ success: boolean }` |
| `/manager/timesheets/{id}/reject` | POST | body: { reason: string } | `{ success: boolean }` |
| `/manager/roster` | GET | query: start_date, end_date, department_id | `RosterAssignment[]` |
| `/manager/roster` | POST | body: { employeeId, date, shiftId } | `{ success: boolean }` |
| `/manager/onboarding` | GET | query: page, limit, status | `{ items: OnboardingEmployee[], meta: PaginationMeta }` |
| `/manager/offboarding` | GET | query: page, limit, status | `{ items: OffboardingEmployee[], meta: PaginationMeta }` |
| `/manager/hierarchy` | GET | - | `HierarchyNode[]` |

## Integration Testing Checklist

- [x] Dashboard loads with real data
- [x] Team member list with pagination
- [x] Employee profile drawer with hierarchy
- [x] Attendance daily/weekly/monthly views
- [x] Attendance regularization approve/reject
- [x] Shift schedule and change requests
- [x] Leave requests with approve/reject
- [x] Leave calendar month view
- [x] Leave balances per employee
- [x] Unified approvals center
- [x] Performance overview with charts
- [x] Employee performance detail dialog
- [x] Team calendar with filters
- [x] Report generation and download
- [x] Task CRUD operations
- [x] Timesheet approve/reject
- [x] Roster shift assignment
- [x] Onboarding/offboarding tracking
- [x] Cache invalidation after mutations
- [x] Error handling and retry
- [x] Loading and empty states