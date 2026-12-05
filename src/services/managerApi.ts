import { api } from "@/api/client";
import { reviewLeave } from "@/services/leavesApi";
import type {
  EmployeeSummary,
  AttendanceRecord,
  AttendanceTrendsResponse,
  AttendanceDistributionResponse,
  WeeklyAttendanceResponse,
  AttendanceRateKPIResponse,
  AttendanceAnalyticsFilters,
} from "./attendance/types";
import type { LeaveRequest, LeaveRequestExtended, LeaveRequestResponse, LeaveBalance, LeavePaginationMeta } from "@/features/leaves/types";

export interface ManagerKpi {
  id: string;
  label: string;
  value: string | number;
  change: string;
  changeType: "up" | "down" | "neutral";
  accent: string;
  bgAccent: string;
  spark: { v: number }[];
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  department: string;
  designation: string;
  employeeId: string;
  status: "present" | "absent" | "leave" | "wfh" | "late";
  avatar: string;
  location: "office" | "remote" | "hybrid";
  performanceScore: number;
  joinDate: string;
  email: string;
  phone: string;
  reportingManager: string;
  employmentStatus: string;
}

export interface DepartmentDistribution {
  name: string;
  count: number;
  fill: string;
}

export interface AttendanceSummaryItem {
  label: string;
  count: number;
  color: string;
  bg: string;
}

export interface WeeklyAttendanceDataPoint {
  day: string;
  present: number;
  wfh: number;
  late: number;
  absent: number;
}

export interface AttendanceActionRecord {
  id: string;
  name: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  status: "present" | "late" | "wfh" | "absent" | "half-day";
  regularisationRequired: boolean;
  overtime?: string;
}

export interface TeamGoal {
  id: string;
  goal: string;
  owner: string;
  progress: number;
  dueDate: string;
  priority: "high" | "medium" | "low";
}

export interface PerformanceMonthlyData {
  month: string;
  score: number;
}

export interface TopPerformer {
  name: string;
  role: string;
  score: number;
  trend: string;
}

export interface LowPerformer {
  name: string;
  role: string;
  score: number;
  trend: string;
  action: string;
}

export interface HiringRequest {
  id: string;
  role: string;
  department: string;
  status: "pending" | "approved" | "interviewing" | "offer";
  applicants: number;
  targetDate: string;
  priority: "high" | "medium" | "low";
}

export interface ManagerInterview {
  candidate: string;
  role: string;
  type: string;
  time: string;
  stage: string;
}

export interface CandidatePipelineStage {
  stage: string;
  count: number;
}

export interface TeamAssetSummary {
  label: string;
  count: number;
}

export interface TeamAsset {
  id: string;
  name: string;
  assignedTo: string;
  tag: string;
  since: string;
  status: "assigned" | "pending-return" | "damaged" | "returned";
}

export interface AIInsight {
  category: string;
  level: "high" | "moderate" | "low" | "positive";
  detail: string;
  action: string;
  score: number;
}

export interface ManagerDashboardData {
  direct_reports_count: number;
  team_attendance_rate: number;
  pending_leave_approvals: number;
  upcoming_reviews: number;
  team_productivity_score: number;
}

export interface TeamAttendanceFilters {
  startDate?: string;
  endDate?: string;
  employeeId?: string;
  departmentId?: string;
  status?: string;
  page?: number;
  limit?: number;
}

export interface TeamAttendanceResponse {
  items: AttendanceRecord[];
  meta: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
  summary: {
    totalEmployees: number;
    present: number;
    late: number;
    absent: number;
    onLeave: number;
    wfh: number;
  };
}

export interface TeamLeaveFilters {
  page?: number;
  limit?: number;
  status?: string;
  department?: string;
  employeeId?: string;
  search?: string;
  fromDate?: string;
  toDate?: string;
}

export interface TeamLeaveResponse {
  items: LeaveRequestExtended[];
  meta: LeavePaginationMeta;
}

export interface TeamPerformanceFilters {
  employeeId?: string;
  departmentId?: string;
  period?: string;
}

export interface TeamPerformanceData {
  employeeId: string;
  employeeName: string;
  department: string;
  designation: string;
  performanceScore: number;
  goals: Array<{
    id: string;
    name: string;
    progress: number;
    dueDate: string;
    priority: string;
  }>;
  kpis: Array<{
    id: string;
    name: string;
    target: number;
    actual: number;
    unit: string;
  }>;
  reviews: Array<{
    id: string;
    period: string;
    rating: number;
    status: string;
  }>;
  feedback: Array<{
    id: string;
    from: string;
    date: string;
    type: string;
    content: string;
  }>;
  meetings: Array<{
    id: string;
    date: string;
    type: string;
    notes: string;
  }>;
  training: Array<{
    id: string;
    name: string;
    status: string;
    dueDate: string;
  }>;
}

export interface TeamCalendarEvent {
  id: string;
  title: string;
  type: "leave" | "holiday" | "shift" | "meeting" | "birthday" | "anniversary" | "deadline";
  startDate: string;
  endDate: string;
  employeeId?: string;
  employeeName?: string;
  department?: string;
  status?: string;
  color?: string;
}

export interface TeamCalendarResponse {
  events: TeamCalendarEvent[];
}

export interface ReportFilters {
  reportType: "attendance" | "absenteeism" | "late-arrivals" | "leave-utilization" | "productivity" | "overtime" | "timesheets" | "performance" | "approval-turnaround";
  startDate: string;
  endDate: string;
  employeeIds?: string[];
  departmentIds?: string[];
  format?: "json" | "csv" | "pdf";
}

export interface ReportResponse {
  data: unknown;
  downloadUrl?: string;
}

function unwrapData<T>(res: any): T {
  const data = res?.data?.data ?? res?.data ?? res;
  if (data && typeof data === "object" && "success" in data) {
    if (data.success === false) {
      throw new Error(data.message || "API request failed");
    }
    return data.data as T;
  }
  return data as T;
}

function unwrapPaginated<T>(res: any): { items: T[]; meta: LeavePaginationMeta } {
  const payload = res?.data?.data ?? res?.data ?? res;
  if (payload && typeof payload === "object") {
    if (payload.success === false) {
      throw new Error(payload.message || "API request failed");
    }
    let items: T[] = [];
    let meta: LeavePaginationMeta = { total: 0, page: 1, limit: 20, pages: 1 };
    
    if (Array.isArray(payload)) {
      items = payload as T[];
    } else if (Array.isArray(payload.items)) {
      items = payload.items as T[];
      meta = payload.meta ?? meta;
    } else if (Array.isArray(payload.data)) {
      items = payload.data as T[];
      meta = payload.meta ?? meta;
    }
    
    return { items, meta };
  }
  return { items: [], meta: { total: 0, page: 1, limit: 20, pages: 1 } };
}

export const managerApi = {
  async getDashboardData(): Promise<ManagerDashboardData> {
    const res = await api.get<{ data: ManagerDashboardData }>("/managers/dashboard", {
      headers: { "x-skip-cache": "true" },
    });
    return res.data;
  },

  async getTeamMembers(params?: { page?: number; limit?: number; search?: string; departmentId?: string; status?: string }): Promise<{ items: TeamMember[]; meta: { total: number; page: number; limit: number; pages: number } }> {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", String(params.page));
    if (params?.limit) searchParams.set("limit", String(params.limit));
    if (params?.search) searchParams.set("search", params.search);
    if (params?.departmentId) searchParams.set("department_id", params.departmentId);
    if (params?.status) searchParams.set("status", params.status);

    const res = await api.get(`/managers/team?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapPaginated<TeamMember>(res);
  },

  async getTeamMemberDetail(employeeId: string): Promise<TeamMember> {
    const res = await api.get(`/manager/team/${employeeId}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapData<TeamMember>(res);
  },

  async getTeamAttendance(filters?: TeamAttendanceFilters): Promise<TeamAttendanceResponse> {
    const searchParams = new URLSearchParams();
    if (filters?.startDate) searchParams.set("start_date", filters.startDate);
    if (filters?.endDate) searchParams.set("end_date", filters.endDate);
    if (filters?.employeeId) searchParams.set("employee_id", filters.employeeId);
    if (filters?.departmentId) searchParams.set("department_id", filters.departmentId);
    if (filters?.status) searchParams.set("status", filters.status);
    if (filters?.page) searchParams.set("page", String(filters.page));
    if (filters?.limit) searchParams.set("limit", String(filters.limit));

    const res = await api.get(`/manager/attendance?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapData<TeamAttendanceResponse>(res);
  },

  async getAttendanceRegularizationRequests(params?: { page?: number; limit?: number; status?: string }): Promise<{ items: any[]; meta: LeavePaginationMeta }> {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", String(params.page));
    if (params?.limit) searchParams.set("limit", String(params.limit));
    if (params?.status) searchParams.set("status", params.status);

    const res = await api.get(`/manager/attendance/regularization?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapPaginated<any>(res);
  },

  async approveAttendanceRegularization(requestId: string, note?: string): Promise<any> {
    const res = await api.post(`/manager/attendance/regularization/${requestId}/approve`, { note });
    return unwrapData<any>(res);
  },

  async rejectAttendanceRegularization(requestId: string, reason: string): Promise<any> {
    const res = await api.post(`/manager/attendance/regularization/${requestId}/reject`, { reason });
    return unwrapData<any>(res);
  },

  async getShiftSchedule(params?: { startDate?: string; endDate?: string; employeeId?: string }): Promise<any[]> {
    const searchParams = new URLSearchParams();
    if (params?.startDate) searchParams.set("start_date", params.startDate);
    if (params?.endDate) searchParams.set("end_date", params.endDate);
    if (params?.employeeId) searchParams.set("employee_id", params.employeeId);

    const res = await api.get(`/manager/shifts/schedule?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapData<any[]>(res);
  },

  async getShiftChangeRequests(params?: { page?: number; limit?: number; status?: string }): Promise<{ items: any[]; meta: LeavePaginationMeta }> {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", String(params.page));
    if (params?.limit) searchParams.set("limit", String(params.limit));
    if (params?.status) searchParams.set("status", params.status);

    const res = await api.get(`/manager/shifts/change-requests?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapPaginated<any>(res);
  },

  async approveShiftChangeRequest(requestId: string, note?: string): Promise<any> {
    const res = await api.post(`/manager/shifts/change-requests/${requestId}/approve`, { note });
    return unwrapData<any>(res);
  },

  async rejectShiftChangeRequest(requestId: string, reason: string): Promise<any> {
    const res = await api.post(`/manager/shifts/change-requests/${requestId}/reject`, { reason });
    return unwrapData<any>(res);
  },

  async getTeamLeaveRequests(filters?: TeamLeaveFilters): Promise<TeamLeaveResponse> {
    const searchParams = new URLSearchParams();
    if (filters?.page) searchParams.set("page", String(filters.page));
    if (filters?.limit) searchParams.set("limit", String(filters.limit));
    if (filters?.status && filters.status !== "all") searchParams.set("status", filters.status);
    if (filters?.department) searchParams.set("department", filters.department);
    if (filters?.employeeId) searchParams.set("employee_id", filters.employeeId);
    if (filters?.search) searchParams.set("search", filters.search);
    if (filters?.fromDate) searchParams.set("from_date", filters.fromDate);
    if (filters?.toDate) searchParams.set("to_date", filters.toDate);

    const res = await api.get(`/manager/leaves/requests?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapData<TeamLeaveResponse>(res);
  },

  async getTeamLeaveCalendar(startDate: string, endDate: string): Promise<TeamCalendarResponse> {
    const res = await api.get(`/manager/leaves/calendar`, {
      params: { start_date: startDate, end_date: endDate },
      headers: { "x-skip-cache": "true" },
    });
    return unwrapData<TeamCalendarResponse>(res);
  },

  async getTeamLeaveHistory(filters?: TeamLeaveFilters): Promise<TeamLeaveResponse> {
    const searchParams = new URLSearchParams();
    if (filters?.page) searchParams.set("page", String(filters.page));
    if (filters?.limit) searchParams.set("limit", String(filters.limit));
    if (filters?.status && filters.status !== "all") searchParams.set("status", filters.status);
    if (filters?.department) searchParams.set("department", filters.department);
    if (filters?.employeeId) searchParams.set("employee_id", filters.employeeId);
    if (filters?.fromDate) searchParams.set("from_date", filters.fromDate);
    if (filters?.toDate) searchParams.set("to_date", filters.toDate);

    const res = await api.get(`/manager/leaves/history?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapData<TeamLeaveResponse>(res);
  },

  async getEmployeeLeaveBalances(employeeId: string): Promise<LeaveBalance[]> {
    const res = await api.get(`/manager/leaves/balances/${employeeId}`, {
      headers: { "x-skip-cache": "true" },
    });
    const data = unwrapData<LeaveBalance[]>(res);
    if (!Array.isArray(data)) throw new Error("Invalid employee leave balance response");
    return data;
  },

  async reviewLeaveRequest(leaveId: string, status: "APPROVED" | "REJECTED", rejectionReason?: string): Promise<LeaveRequestResponse> {
    return reviewLeave(leaveId, { status, rejection_reason: rejectionReason });
  },

  async getPendingApprovals(): Promise<{
    leaveRequests: LeaveRequestExtended[];
    attendanceRegularizations: any[];
    expenseRequests: any[];
    travelRequests: any[];
    timesheets: any[];
    shiftChanges: any[];
    wfhRequests: any[];
  }> {
    const res = await api.get("/manager/approvals/pending", {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapData<any>(res);
  },

  async getTeamPerformance(filters?: TeamPerformanceFilters): Promise<TeamPerformanceData[]> {
    const searchParams = new URLSearchParams();
    if (filters?.employeeId) searchParams.set("employee_id", filters.employeeId);
    if (filters?.departmentId) searchParams.set("department_id", filters.departmentId);
    if (filters?.period) searchParams.set("period", filters.period);

    const res = await api.get(`/manager/performance?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapData<TeamPerformanceData[]>(res);
  },

  async getEmployeePerformanceDetail(employeeId: string): Promise<TeamPerformanceData> {
    const res = await api.get(`/manager/performance/${employeeId}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapData<TeamPerformanceData>(res);
  },

  async getTeamCalendar(startDate: string, endDate: string): Promise<TeamCalendarResponse> {
    const res = await api.get("/manager/calendar", {
      params: { start_date: startDate, end_date: endDate },
      headers: { "x-skip-cache": "true" },
    });
    return unwrapData<TeamCalendarResponse>(res);
  },

  async generateReport(filters: ReportFilters): Promise<ReportResponse> {
    const res = await api.post("/manager/reports/generate", filters);
    return unwrapData<ReportResponse>(res);
  },

  async getReportTemplates(): Promise<Array<{ id: string; name: string; description: string; type: string }>> {
    const res = await api.get("/manager/reports/templates", {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapData<any[]>(res);
  },

  async getTeamTasks(params?: { page?: number; limit?: number; status?: string; employeeId?: string }): Promise<{ items: any[]; meta: LeavePaginationMeta }> {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", String(params.page));
    if (params?.limit) searchParams.set("limit", String(params.limit));
    if (params?.status) searchParams.set("status", params.status);
    if (params?.employeeId) searchParams.set("employee_id", params.employeeId);

    const res = await api.get(`/manager/tasks?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapPaginated<any>(res);
  },

  async createTask(data: { title: string; description: string; assigneeId: string; dueDate: string; priority: string }): Promise<any> {
    const res = await api.post("/manager/tasks", data);
    return unwrapData<any>(res);
  },

  async updateTask(taskId: string, data: Partial<{ title: string; description: string; assigneeId: string; dueDate: string; priority: string; status: string }>): Promise<any> {
    const res = await api.patch(`/manager/tasks/${taskId}`, data);
    return unwrapData<any>(res);
  },

  async getTimesheets(params?: { page?: number; limit?: number; startDate?: string; endDate?: string; employeeId?: string; status?: string }): Promise<{ items: any[]; meta: LeavePaginationMeta }> {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", String(params.page));
    if (params?.limit) searchParams.set("limit", String(params.limit));
    if (params?.startDate) searchParams.set("start_date", params.startDate);
    if (params?.endDate) searchParams.set("end_date", params.endDate);
    if (params?.employeeId) searchParams.set("employee_id", params.employeeId);
    if (params?.status) searchParams.set("status", params.status);

    const res = await api.get(`/manager/timesheets?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapPaginated<any>(res);
  },

  async approveTimesheet(timesheetId: string): Promise<any> {
    const res = await api.post(`/manager/timesheets/${timesheetId}/approve`);
    return unwrapData<any>(res);
  },

  async rejectTimesheet(timesheetId: string, reason: string): Promise<any> {
    const res = await api.post(`/manager/timesheets/${timesheetId}/reject`, { reason });
    return unwrapData<any>(res);
  },

  async getRoster(params?: { startDate?: string; endDate?: string; departmentId?: string }): Promise<any[]> {
    const searchParams = new URLSearchParams();
    if (params?.startDate) searchParams.set("date_from", params.startDate);
    if (params?.endDate) searchParams.set("date_to", params.endDate);
    if (params?.departmentId) searchParams.set("department", params.departmentId);

    const res = await api.get(`/attendance/rosters?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    const data = unwrapData<any[]>(res);
    
    return data.map((item: any) => ({
      employee_id: item.employeeId || item.employee_id,
      date: item.date,
      shift_name: item.shift,
      shift_type: item.shift?.toLowerCase().includes("night") ? "night" : 
                  item.shift?.toLowerCase().includes("evening") ? "evening" : 
                  item.shift?.toLowerCase().includes("morning") ? "morning" : "off",
      shift_id: item.shiftId || item.shift_id,
      start_time: item.startTime || item.start_time,
      end_time: item.endTime || item.end_time,
      working_hours: item.workingHours ?? item.working_hours,
      break_time: item.breakTime || item.break_time,
      location: item.location,
      manager: item.manager,
      status: item.status,
      id: item.id,
    }));
  },

  async updateRoster(data: { employeeId: string; date: string; shiftId: string }): Promise<any> {
    const searchParams = new URLSearchParams();
    searchParams.set("employee_id", data.employeeId);
    searchParams.set("date_from", data.date);
    searchParams.set("date_to", data.date);
    
    const existingRes = await api.get(`/attendance/rosters?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    const existingData = unwrapData<any[]>(existingRes);
    const existingEntry = existingData.find((item: any) => 
      (item.employeeId || item.employee_id) === data.employeeId && item.date === data.date
    );

    const payload = {
      employee_id: data.employeeId,
      date: data.date,
      shift: data.shiftId,
      shift_id: data.shiftId,
    };

    if (existingEntry) {
      const res = await api.put(`/attendance/rosters/${existingEntry.id}`, payload);
      return unwrapData<any>(res);
    } else {
      const res = await api.post("/attendance/rosters", payload);
      return unwrapData<any>(res);
    }
  },

  async getOnboardingEmployees(params?: { page?: number; limit?: number; status?: string }): Promise<{ items: any[]; meta: LeavePaginationMeta }> {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", String(params.page));
    if (params?.limit) searchParams.set("limit", String(params.limit));
    if (params?.status) searchParams.set("status", params.status);

    const res = await api.get(`/manager/onboarding?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapPaginated<any>(res);
  },

  async getOffboardingEmployees(params?: { page?: number; limit?: number; status?: string }): Promise<{ items: any[]; meta: LeavePaginationMeta }> {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", String(params.page));
    if (params?.limit) searchParams.set("limit", String(params.limit));
    if (params?.status) searchParams.set("status", params.status);

    const res = await api.get(`/manager/offboarding?${searchParams.toString()}`, {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapPaginated<any>(res);
  },

  async getTeamHierarchy(): Promise<any> {
    const res = await api.get("/manager/hierarchy", {
      headers: { "x-skip-cache": "true" },
    });
    return unwrapData<any>(res);
  },
};

export default managerApi;
