import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
  type UseMutationOptions,
} from "@tanstack/react-query";
import { managerApi } from "@/services/managerApi";
import type {
  ManagerDashboardData,
  TeamMember,
  TeamAttendanceResponse,
  TeamAttendanceFilters,
  TeamLeaveFilters,
  TeamLeaveResponse,
  TeamPerformanceData,
  TeamCalendarResponse,
  ReportFilters,
  ReportResponse,
} from "@/services/managerApi";
import type { LeavePaginationMeta } from "@/features/leaves/types";

export const managerQueryKeys = {
  all: ["manager"] as const,
  dashboard: () => [...managerQueryKeys.all, "dashboard"] as const,
  teamMembers: (params?: { page?: number; limit?: number; search?: string; departmentId?: string; status?: string }) =>
    [...managerQueryKeys.all, "team", "members", params] as const,
  teamMember: (employeeId: string) => [...managerQueryKeys.all, "team", "member", employeeId] as const,
  teamAttendance: (filters?: TeamAttendanceFilters) =>
    [...managerQueryKeys.all, "attendance", filters] as const,
  attendanceRegularization: (params?: { page?: number; limit?: number; status?: string }) =>
    [...managerQueryKeys.all, "attendance", "regularization", params] as const,
  shiftSchedule: (params?: { startDate?: string; endDate?: string; employeeId?: string }) =>
    [...managerQueryKeys.all, "shifts", "schedule", params] as const,
  shiftChangeRequests: (params?: { page?: number; limit?: number; status?: string }) =>
    [...managerQueryKeys.all, "shifts", "change-requests", params] as const,
  teamLeaveRequests: (filters?: TeamLeaveFilters) =>
    [...managerQueryKeys.all, "leaves", "requests", filters] as const,
  teamLeaveCalendar: (startDate: string, endDate: string) =>
    [...managerQueryKeys.all, "leaves", "calendar", startDate, endDate] as const,
  teamLeaveHistory: (filters?: TeamLeaveFilters) =>
    [...managerQueryKeys.all, "leaves", "history", filters] as const,
  employeeLeaveBalances: (employeeId: string) =>
    [...managerQueryKeys.all, "leaves", "balances", employeeId] as const,
  pendingApprovals: () => [...managerQueryKeys.all, "approvals", "pending"] as const,
  teamPerformance: (filters?: { employeeId?: string; departmentId?: string; period?: string }) =>
    [...managerQueryKeys.all, "performance", filters] as const,
  employeePerformance: (employeeId: string) =>
    [...managerQueryKeys.all, "performance", "employee", employeeId] as const,
  teamCalendar: (startDate: string, endDate: string) =>
    [...managerQueryKeys.all, "calendar", startDate, endDate] as const,
  reportTemplates: () => [...managerQueryKeys.all, "reports", "templates"] as const,
  teamTasks: (params?: { page?: number; limit?: number; status?: string; employeeId?: string }) =>
    [...managerQueryKeys.all, "tasks", params] as const,
  timesheets: (params?: { page?: number; limit?: number; startDate?: string; endDate?: string; employeeId?: string; status?: string }) =>
    [...managerQueryKeys.all, "timesheets", params] as const,
  roster: (params?: { startDate?: string; endDate?: string; departmentId?: string }) =>
    [...managerQueryKeys.all, "roster", params] as const,
  onboardingEmployees: (params?: { page?: number; limit?: number; status?: string }) =>
    [...managerQueryKeys.all, "onboarding", params] as const,
  offboardingEmployees: (params?: { page?: number; limit?: number; status?: string }) =>
    [...managerQueryKeys.all, "offboarding", params] as const,
  teamHierarchy: () => [...managerQueryKeys.all, "hierarchy"] as const,
};

export function useManagerDashboard(
  options?: UseQueryOptions<ManagerDashboardData, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.dashboard(),
    queryFn: () => managerApi.getDashboardData(),
    staleTime: 1000 * 60 * 5,
    ...options,
  });
}

export function useTeamMembers(
  params?: { page?: number; limit?: number; search?: string; departmentId?: string; status?: string },
  options?: UseQueryOptions<{ items: TeamMember[]; meta: { total: number; page: number; limit: number; pages: number } }, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.teamMembers(params),
    queryFn: () => managerApi.getTeamMembers(params),
    staleTime: 1000 * 60 * 2,
    ...options,
  });
}

export function useTeamMember(
  employeeId: string,
  options?: UseQueryOptions<TeamMember, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.teamMember(employeeId),
    queryFn: () => managerApi.getTeamMemberDetail(employeeId),
    enabled: !!employeeId,
    staleTime: 1000 * 60 * 5,
    ...options,
  });
}

export function useTeamAttendance(
  filters?: TeamAttendanceFilters,
  options?: UseQueryOptions<TeamAttendanceResponse, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.teamAttendance(filters),
    queryFn: () => managerApi.getTeamAttendance(filters),
    staleTime: 1000 * 30,
    ...options,
  });
}

export function useAttendanceRegularizationRequests(
  params?: { page?: number; limit?: number; status?: string },
  options?: UseQueryOptions<{ items: any[]; meta: LeavePaginationMeta }, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.attendanceRegularization(params),
    queryFn: () => managerApi.getAttendanceRegularizationRequests(params),
    staleTime: 1000 * 30,
    ...options,
  });
}

export function useApproveAttendanceRegularization(
  options?: UseMutationOptions<any, Error, { requestId: string; note?: string }>
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, note }) => managerApi.approveAttendanceRegularization(requestId, note),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.attendanceRegularization() });
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.teamAttendance() });
    },
    ...options,
  });
}

export function useRejectAttendanceRegularization(
  options?: UseMutationOptions<any, Error, { requestId: string; reason: string }>
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, reason }) => managerApi.rejectAttendanceRegularization(requestId, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.attendanceRegularization() });
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.teamAttendance() });
    },
    ...options,
  });
}

export function useShiftSchedule(
  params?: { startDate?: string; endDate?: string; employeeId?: string },
  options?: UseQueryOptions<any[], Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.shiftSchedule(params),
    queryFn: () => managerApi.getShiftSchedule(params),
    staleTime: 1000 * 60 * 5,
    ...options,
  });
}

export function useShiftChangeRequests(
  params?: { page?: number; limit?: number; status?: string },
  options?: UseQueryOptions<{ items: any[]; meta: LeavePaginationMeta }, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.shiftChangeRequests(params),
    queryFn: () => managerApi.getShiftChangeRequests(params),
    staleTime: 1000 * 60 * 2,
    ...options,
  });
}

export function useApproveShiftChangeRequest(
  options?: UseMutationOptions<any, Error, { requestId: string; note?: string }>
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, note }) => managerApi.approveShiftChangeRequest(requestId, note),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.shiftChangeRequests() });
    },
    ...options,
  });
}

export function useRejectShiftChangeRequest(
  options?: UseMutationOptions<any, Error, { requestId: string; reason: string }>
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, reason }) => managerApi.rejectShiftChangeRequest(requestId, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.shiftChangeRequests() });
    },
    ...options,
  });
}

export function useTeamLeaveRequests(
  filters?: TeamLeaveFilters,
  options?: UseQueryOptions<TeamLeaveResponse, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.teamLeaveRequests(filters),
    queryFn: () => managerApi.getTeamLeaveRequests(filters),
    staleTime: 1000 * 30,
    ...options,
  });
}

export function useTeamLeaveCalendar(
  startDate: string,
  endDate: string,
  options?: UseQueryOptions<TeamCalendarResponse, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.teamLeaveCalendar(startDate, endDate),
    queryFn: () => managerApi.getTeamLeaveCalendar(startDate, endDate),
    enabled: !!startDate && !!endDate,
    staleTime: 1000 * 60 * 5,
    ...options,
  });
}

export function useTeamLeaveHistory(
  filters?: TeamLeaveFilters,
  options?: UseQueryOptions<TeamLeaveResponse, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.teamLeaveHistory(filters),
    queryFn: () => managerApi.getTeamLeaveHistory(filters),
    staleTime: 1000 * 60 * 2,
    ...options,
  });
}

export function useEmployeeLeaveBalances(
  employeeId: string,
  options?: UseQueryOptions<any[], Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.employeeLeaveBalances(employeeId),
    queryFn: () => managerApi.getEmployeeLeaveBalances(employeeId),
    enabled: !!employeeId,
    staleTime: 1000 * 60 * 5,
    ...options,
  });
}

export function useReviewLeaveRequest(
  options?: UseMutationOptions<any, Error, { leaveId: string; status: "APPROVED" | "REJECTED"; rejectionReason?: string }>
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ leaveId, status, rejectionReason }) => managerApi.reviewLeaveRequest(leaveId, status, rejectionReason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.all });
      queryClient.invalidateQueries({ queryKey: ["leaves"] });
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
      queryClient.invalidateQueries({ queryKey: ["payroll"] });
    },
    ...options,
  });
}

export function usePendingApprovals(
  options?: UseQueryOptions<any, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.pendingApprovals(),
    queryFn: () => managerApi.getPendingApprovals(),
    staleTime: 1000 * 30,
    ...options,
  });
}

export function useTeamPerformance(
  filters?: { employeeId?: string; departmentId?: string; period?: string },
  options?: UseQueryOptions<TeamPerformanceData[], Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.teamPerformance(filters),
    queryFn: () => managerApi.getTeamPerformance(filters),
    staleTime: 1000 * 60 * 5,
    ...options,
  });
}

export function useEmployeePerformance(
  employeeId: string,
  options?: UseQueryOptions<TeamPerformanceData, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.employeePerformance(employeeId),
    queryFn: () => managerApi.getEmployeePerformanceDetail(employeeId),
    enabled: !!employeeId,
    staleTime: 1000 * 60 * 5,
    ...options,
  });
}

export function useTeamCalendar(
  startDate: string,
  endDate: string,
  options?: UseQueryOptions<TeamCalendarResponse, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.teamCalendar(startDate, endDate),
    queryFn: () => managerApi.getTeamCalendar(startDate, endDate),
    enabled: !!startDate && !!endDate,
    staleTime: 1000 * 60 * 5,
    ...options,
  });
}

export function useGenerateReport(
  options?: UseMutationOptions<ReportResponse, Error, ReportFilters>
) {
  return useMutation({
    mutationFn: (filters) => managerApi.generateReport(filters),
    ...options,
  });
}

export function useReportTemplates(
  options?: UseQueryOptions<any[], Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.reportTemplates(),
    queryFn: () => managerApi.getReportTemplates(),
    staleTime: 1000 * 60 * 10,
    ...options,
  });
}

export function useTeamTasks(
  params?: { page?: number; limit?: number; status?: string; employeeId?: string },
  options?: UseQueryOptions<{ items: any[]; meta: LeavePaginationMeta }, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.teamTasks(params),
    queryFn: () => managerApi.getTeamTasks(params),
    staleTime: 1000 * 60 * 2,
    ...options,
  });
}

export function useCreateTask(
  options?: UseMutationOptions<any, Error, { title: string; description: string; assigneeId: string; dueDate: string; priority: string }>
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data) => managerApi.createTask(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.teamTasks() });
    },
    ...options,
  });
}

export function useUpdateTask(
  options?: UseMutationOptions<any, Error, { taskId: string; data: Partial<{ title: string; description: string; assigneeId: string; dueDate: string; priority: string; status: string }> }>
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, data }) => managerApi.updateTask(taskId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.teamTasks() });
    },
    ...options,
  });
}

export function useTimesheets(
  params?: { page?: number; limit?: number; startDate?: string; endDate?: string; employeeId?: string; status?: string },
  options?: UseQueryOptions<{ items: any[]; meta: LeavePaginationMeta }, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.timesheets(params),
    queryFn: () => managerApi.getTimesheets(params),
    staleTime: 1000 * 60 * 2,
    ...options,
  });
}

export function useApproveTimesheet(
  options?: UseMutationOptions<any, Error, string>
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (timesheetId) => managerApi.approveTimesheet(timesheetId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.timesheets() });
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.pendingApprovals() });
    },
    ...options,
  });
}

export function useRejectTimesheet(
  options?: UseMutationOptions<any, Error, { timesheetId: string; reason: string }>
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ timesheetId, reason }) => managerApi.rejectTimesheet(timesheetId, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.timesheets() });
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.pendingApprovals() });
    },
    ...options,
  });
}

export function useRoster(
  params?: { startDate?: string; endDate?: string; departmentId?: string },
  options?: UseQueryOptions<any[], Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.roster(params),
    queryFn: () => managerApi.getRoster(params),
    staleTime: 1000 * 60 * 5,
    ...options,
  });
}

export function useUpdateRoster(
  options?: UseMutationOptions<any, Error, { employeeId: string; date: string; shiftId: string }>
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data) => managerApi.updateRoster(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerQueryKeys.roster() });
    },
    ...options,
  });
}

export function useOnboardingEmployees(
  params?: { page?: number; limit?: number; status?: string },
  options?: UseQueryOptions<{ items: any[]; meta: LeavePaginationMeta }, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.onboardingEmployees(params),
    queryFn: () => managerApi.getOnboardingEmployees(params),
    staleTime: 1000 * 60 * 5,
    ...options,
  });
}

export function useOffboardingEmployees(
  params?: { page?: number; limit?: number; status?: string },
  options?: UseQueryOptions<{ items: any[]; meta: LeavePaginationMeta }, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.offboardingEmployees(params),
    queryFn: () => managerApi.getOffboardingEmployees(params),
    staleTime: 1000 * 60 * 5,
    ...options,
  });
}

export function useTeamHierarchy(
  options?: UseQueryOptions<any, Error>
) {
  return useQuery({
    queryKey: managerQueryKeys.teamHierarchy(),
    queryFn: () => managerApi.getTeamHierarchy(),
    staleTime: 1000 * 60 * 10,
    ...options,
  });
}
