import { useState, useCallback, useMemo } from "react";
import { motion } from "framer-motion";
import {
  Calendar,
  Filter,
  Download,
  ChevronLeft,
  ChevronRight,
  Eye,
  AlertTriangle,
  Clock,
  UserCheck,
  UserX as UserXIcon,
  Home,
  Wifi as WifiIcon,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api, apiInstance } from "@/api";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTeamAttendance, useAttendanceRegularizationRequests, useApproveAttendanceRegularization, useRejectAttendanceRegularization, useShiftSchedule, useShiftChangeRequests, useApproveShiftChangeRequest, useRejectShiftChangeRequest } from "@/hooks/useManagerApi";
import { useTeamMembers } from "@/hooks/useManagerApi";
import { formatDateStr, getTodayDateString } from "@/features/leaves/mappers";
import { statusBadgeClass } from "@/lib/status-styles";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { SimplePagination } from "@/components/ui/pagination";
import {
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  Cell,
} from "recharts";

const STATUS_CONFIG = {
  present: { label: "Present", class: statusBadgeClass("active"), icon: UserCheck },
  absent: { label: "Absent", class: statusBadgeClass("critical"), icon: UserXIcon },
  leave: { label: "On Leave", class: statusBadgeClass("warning"), icon: Home },
  wfh: { label: "WFH", class: statusBadgeClass("info"), icon: WifiIcon },
  late: { label: "Late", class: statusBadgeClass("warning"), icon: Clock },
  "half-day": { label: "Half Day", class: statusBadgeClass("warning"), icon: Clock },
};

export function AttendanceManagementPage() {
  const [dateRange, setDateRange] = useState<{ from: Date | undefined; to: Date | undefined }>({
    from: new Date(new Date().setDate(new Date().getDate() - 6)),
    to: new Date(),
  });
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [activeTab, setActiveTab] = useState<string>("daily");

  const { data: teamMembers } = useTeamMembers({ limit: 500 });
  const employees = teamMembers?.items || [];

  const filters = useMemo(() => ({
    startDate: dateRange.from ? dateRange.from.toISOString().split("T")[0] : undefined,
    endDate: dateRange.to ? dateRange.to.toISOString().split("T")[0] : undefined,
    employeeId: employeeFilter,
    departmentId: departmentFilter,
    status: statusFilter,
    page,
    limit,
  }), [dateRange, employeeFilter, departmentFilter, statusFilter, page, limit]);

  const { data: attendanceData, isLoading: attendanceLoading, refetch: refetchAttendance } = useTeamAttendance(filters);
  const { data: regularizationData, isLoading: regLoading } = useAttendanceRegularizationRequests({ page, limit, status: statusFilter });
  const { data: shiftData, isLoading: shiftLoading } = useShiftSchedule({ startDate: dateRange.from?.toISOString().split("T")[0], endDate: dateRange.to?.toISOString().split("T")[0] });
  const { data: shiftChangeData, isLoading: shiftChangeLoading } = useShiftChangeRequests({ page, limit, status: statusFilter });

  const approveReg = useApproveAttendanceRegularization();
  const rejectReg = useRejectAttendanceRegularization();
  const approveShift = useApproveShiftChangeRequest();
  const rejectShift = useRejectShiftChangeRequest();

  const handleExport = useCallback(async () => {
    try {
      const res = await apiInstance.get("/manager/attendance/export", {
        params: {
          start_date: dateRange.from?.toISOString().split("T")[0],
          end_date: dateRange.to?.toISOString().split("T")[0],
          employee_id: employeeFilter,
          department_id: departmentFilter,
          status: statusFilter,
        },
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `attendance-${dateRange.from?.toISOString().split("T")[0]}-to-${dateRange.to?.toISOString().split("T")[0]}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success("Attendance data exported successfully");
    } catch (err: any) {
      toast.error(err?.message || "Failed to export data");
    }
  }, [dateRange, employeeFilter, departmentFilter, statusFilter]);

  const summary = attendanceData?.summary || {
    totalEmployees: 0,
    present: 0,
    late: 0,
    absent: 0,
    onLeave: 0,
    wfh: 0,
  };

  if (attendanceLoading && !attendanceData) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold">Team Attendance</h1>
            <p className="text-muted-foreground">Monitor and manage team attendance</p>
          </div>
        </div>
        <Card>
          <CardContent className="pt-0">
            <div className="space-y-4 p-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="h-24 bg-muted rounded-xl border border-border animate-pulse" />
                ))}
              </div>
              <div className="h-64 bg-muted rounded-xl border border-border animate-pulse" />
              <div className="h-10 bg-muted rounded animate-pulse w-1/4" />
              <div className="space-y-3">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="h-12 bg-muted rounded animate-pulse" />
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Team Attendance</h1>
          <p className="text-muted-foreground">Monitor and manage team attendance</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={handleExport} className="gap-2">
            <Download className="h-4 w-4" />
            Export
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="From"
                type="date"
                value={dateRange.from ? dateRange.from.toISOString().split("T")[0] : ""}
                onChange={(e) => setDateRange((prev) => ({ ...prev, from: e.target.value ? new Date(e.target.value) : undefined }))}
                className="w-[160px]"
              />
              <span className="text-muted-foreground">to</span>
              <Input
                placeholder="To"
                type="date"
                value={dateRange.to ? dateRange.to.toISOString().split("T")[0] : ""}
                onChange={(e) => setDateRange((prev) => ({ ...prev, to: e.target.value ? new Date(e.target.value) : undefined }))}
                className="w-[160px]"
              />
            </div>
            <div className="flex items-center gap-2">
              <Select value={employeeFilter} onValueChange={setEmployeeFilter}>
                <SelectTrigger className="w-[200px]">
                  <SelectValue placeholder="All Employees" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Employees</SelectItem>
                  {employees.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.name} ({emp.employeeId})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Departments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Departments</SelectItem>
                  {Array.from(new Set(employees.map((e) => e.department))).map((dept) => (
                    <SelectItem key={dept} value={dept}>{dept}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Status</SelectItem>
                  <SelectItem value="present">Present</SelectItem>
                  <SelectItem value="late">Late</SelectItem>
                  <SelectItem value="absent">Absent</SelectItem>
                  <SelectItem value="leave">On Leave</SelectItem>
                  <SelectItem value="wfh">WFH</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-7">
              <TabsTrigger value="daily">Daily</TabsTrigger>
              <TabsTrigger value="weekly">Weekly</TabsTrigger>
              <TabsTrigger value="monthly">Monthly</TabsTrigger>
              <TabsTrigger value="analytics">Analytics</TabsTrigger>
              <TabsTrigger value="regularization">Regularization</TabsTrigger>
              <TabsTrigger value="shifts">Shift Schedule</TabsTrigger>
              <TabsTrigger value="shift-changes">Shift Changes</TabsTrigger>
            </TabsList>

            <TabsContent value="daily" className="mt-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                <div className="p-4 bg-emerald-50 dark:bg-emerald-900/20 rounded-xl border border-emerald-200 dark:border-emerald-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">Present</p>
                      <p className="font-display text-2xl font-semibold text-emerald-900 dark:text-emerald-100">{summary.present}</p>
                    </div>
                    <UserCheck className="h-8 w-8 text-emerald-500" />
                  </div>
                </div>
                <div className="p-4 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-amber-700 dark:text-amber-300">Late</p>
                      <p className="font-display text-2xl font-semibold text-amber-900 dark:text-amber-100">{summary.late}</p>
                    </div>
                    <Clock className="h-8 w-8 text-amber-500" />
                  </div>
                </div>
                <div className="p-4 bg-destructive/10 dark:bg-destructive/20 rounded-xl border border-destructive/20">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-destructive">Absent</p>
                      <p className="font-display text-2xl font-semibold text-destructive">{summary.absent}</p>
                    </div>
                    <UserXIcon className="h-8 w-8 text-destructive" />
                  </div>
                </div>
                <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-200 dark:border-blue-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-blue-700 dark:text-blue-300">On Leave</p>
                      <p className="font-display text-2xl font-semibold text-blue-900 dark:text-blue-100">{summary.onLeave}</p>
                    </div>
                    <Home className="h-8 w-8 text-blue-500" />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Employee</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Check In</TableHead>
                      <TableHead>Check Out</TableHead>
                      <TableHead>Working Hours</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Location</TableHead>
                      <TableHead className="w-40">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {attendanceData?.items && attendanceData.items.length > 0 ? (
                      attendanceData.items.map((record) => {
                        const statusCfg = STATUS_CONFIG[record.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.present;
                        const StatusIcon = statusCfg.icon;
                        return (
                          <TableRow key={record.id}>
                            <TableCell>{formatDateStr(record.date)}</TableCell>
                            <TableCell className="font-medium">{record.employee_name || "—"}</TableCell>
                            <TableCell className="text-muted-foreground">{record.department || "—"}</TableCell>
                            <TableCell>{record.check_in || "—"}</TableCell>
                            <TableCell>{record.check_out || "—"}</TableCell>
                            <TableCell>{record.working_hours ? `${record.working_hours}h` : "—"}</TableCell>
                            <TableCell>
                              <Badge variant="outline" className={cn(statusCfg.class, "gap-1")}>
                                <StatusIcon className="h-3 w-3" />
                                {statusCfg.label}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-muted-foreground">{record.location || "—"}</TableCell>
                            <TableCell>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon" className="h-8 w-8">
                                    <MoreVertical className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem>
                                    <Eye className="mr-2 h-4 w-4" /> View Details
                                  </DropdownMenuItem>
                                  {(record.status === "late" || record.status === "absent") && (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem onClick={() => approveReg.mutate({ requestId: record.id })}>
                                        Approve Regularization
                                      </DropdownMenuItem>
                                      <DropdownMenuItem onClick={() => rejectReg.mutate({ requestId: record.id, reason: "Invalid request" })}>
                                        Reject Regularization
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    ) : (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                          No attendance records found for the selected filters.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              {attendanceData && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t">
                  <div className="text-sm text-muted-foreground">
                    Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, attendanceData.meta.total)} of {attendanceData.meta.total} records
                  </div>
                  <SimplePagination
                    currentPage={page}
                    totalPages={attendanceData.meta.pages}
                    onPageChange={setPage}
                  />
                </div>
              )}
            </TabsContent>

            <TabsContent value="weekly" className="mt-4">
              <div className="h-64 mb-6">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={attendanceData?.items ? getWeeklyData(attendanceData.items) : []} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid stroke="oklch(0.5 0.02 264 / 0.1)" vertical={false} />
                    <XAxis dataKey="week" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                    <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="present" name="Present" stackId="a" fill="var(--chart-1)" />
                    <Bar dataKey="late" name="Late" stackId="a" fill="var(--chart-3)" />
                    <Bar dataKey="absent" name="Absent" stackId="a" fill="var(--chart-4)" />
                    <Bar dataKey="onLeave" name="On Leave" stackId="a" fill="var(--chart-2)" />
                    <Bar dataKey="wfh" name="WFH" stackId="a" fill="var(--chart-5)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="text-sm text-muted-foreground text-center">Weekly attendance trends</p>
            </TabsContent>

            <TabsContent value="monthly" className="mt-4">
              <div className="h-64 mb-6">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={attendanceData?.items ? getMonthlyData(attendanceData.items) : []} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid stroke="oklch(0.5 0.02 264 / 0.1)" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                    <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="present" name="Present" stroke="var(--chart-1)" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="late" name="Late" stroke="var(--chart-3)" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="absent" name="Absent" stroke="var(--chart-4)" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="onLeave" name="On Leave" stroke="var(--chart-2)" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="text-sm text-muted-foreground text-center">Monthly attendance trends</p>
            </TabsContent>

            <TabsContent value="analytics" className="mt-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                <div className="p-4 bg-card border border-border rounded-xl">
                  <p className="text-sm text-muted-foreground">Attendance Rate</p>
                  <p className="font-display text-3xl font-semibold mt-1">
                    {summary.totalEmployees > 0
                      ? `${(((summary.present + summary.late + summary.wfh) / summary.totalEmployees) * 100).toFixed(1)}%`
                      : "0%"}
                  </p>
                </div>
                <div className="p-4 bg-card border border-border rounded-xl">
                  <p className="text-sm text-muted-foreground">Avg Working Hours</p>
                  <p className="font-display text-3xl font-semibold mt-1">{getAvgWorkingHours(attendanceData?.items || [])}h</p>
                </div>
                <div className="p-4 bg-card border border-border rounded-xl">
                  <p className="text-sm text-muted-foreground">Late Rate</p>
                  <p className="font-display text-3xl font-semibold mt-1 text-amber-600">
                    {summary.totalEmployees > 0
                      ? `${((summary.late / summary.totalEmployees) * 100).toFixed(1)}%`
                      : "0%"}
                  </p>
                </div>
                <div className="p-4 bg-card border border-border rounded-xl">
                  <p className="text-sm text-muted-foreground">Absenteeism Rate</p>
                  <p className="font-display text-3xl font-semibold mt-1 text-destructive">
                    {summary.totalEmployees > 0
                      ? `${((summary.absent / summary.totalEmployees) * 100).toFixed(1)}%`
                      : "0%"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Attendance Distribution</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={[
                          { status: "Present", count: summary.present, fill: "var(--chart-1)" },
                          { status: "Late", count: summary.late, fill: "var(--chart-3)" },
                          { status: "Absent", count: summary.absent, fill: "var(--chart-4)" },
                          { status: "On Leave", count: summary.onLeave, fill: "var(--chart-2)" },
                          { status: "WFH", count: summary.wfh, fill: "var(--chart-5)" },
                        ]} layout="vertical" margin={{ left: 0, right: 16, top: 0, bottom: 0 }}>
                          <CartesianGrid stroke="oklch(0.5 0.02 264 / 0.1)" horizontal={false} />
                          <XAxis type="number" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                          <YAxis type="category" dataKey="status" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={80} />
                          <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                          <Bar dataKey="count" radius={[0, 6, 6, 0]}>
                            {[
                              { status: "Present", count: summary.present, fill: "var(--chart-1)" },
                              { status: "Late", count: summary.late, fill: "var(--chart-3)" },
                              { status: "Absent", count: summary.absent, fill: "var(--chart-4)" },
                              { status: "On Leave", count: summary.onLeave, fill: "var(--chart-2)" },
                              { status: "WFH", count: summary.wfh, fill: "var(--chart-5)" },
                            ].map((entry, index) => (
                              <Cell key={index} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Department-wise Attendance</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={getDepartmentAttendance(attendanceData?.items || [])} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                          <CartesianGrid stroke="oklch(0.5 0.02 264 / 0.1)" vertical={false} />
                          <XAxis dataKey="department" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                          <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                          <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                          <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
                          <Bar dataKey="present" name="Present" fill="var(--chart-1)" />
                          <Bar dataKey="late" name="Late" fill="var(--chart-3)" />
                          <Bar dataKey="absent" name="Absent" fill="var(--chart-4)" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="regularization" className="mt-4">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Request ID</TableHead>
                      <TableHead>Employee</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Submitted</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-40">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {regularizationData?.items && regularizationData.items.length > 0 ? (
                      regularizationData.items.map((req) => (
                        <TableRow key={req.id}>
                          <TableCell className="font-mono text-sm">{req.id}</TableCell>
                          <TableCell className="font-medium">{req.employee_name || "—"}</TableCell>
                          <TableCell>{formatDateStr(req.date)}</TableCell>
                          <TableCell>{req.type || "Regularization"}</TableCell>
                          <TableCell className="max-w-xs truncate">{req.reason || "—"}</TableCell>
                          <TableCell>{formatDateStr(req.created_at)}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className={getStatusBadgeClass(req.status)}>
                              {req.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {req.status === "pending" && (
                              <div className="flex gap-1">
                                <Button size="sm" variant="default" className="h-7 text-xs" onClick={() => approveReg.mutate({ requestId: req.id })}>
                                  Approve
                                </Button>
                                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => rejectReg.mutate({ requestId: req.id, reason: prompt("Rejection reason:") || "Rejected" })}>
                                  Reject
                                </Button>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                          No regularization requests found.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              {regularizationData && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t">
                  <SimplePagination
                    currentPage={page}
                    totalPages={regularizationData.meta.pages}
                    onPageChange={setPage}
                  />
                </div>
              )}
            </TabsContent>

            <TabsContent value="shifts" className="mt-4">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Employee</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Shift</TableHead>
                      <TableHead>Start Time</TableHead>
                      <TableHead>End Time</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shiftData && shiftData.length > 0 ? (
                      shiftData.map((shift) => (
                        <TableRow key={shift.id}>
                          <TableCell>{formatDateStr(shift.date)}</TableCell>
                          <TableCell className="font-medium">{shift.employee_name || "—"}</TableCell>
                          <TableCell className="text-muted-foreground">{shift.department || "—"}</TableCell>
                          <TableCell>{shift.shift_name || "—"}</TableCell>
                          <TableCell>{shift.start_time || "—"}</TableCell>
                          <TableCell>{shift.end_time || "—"}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className={getStatusBadgeClass(shift.status)}>
                              {shift.status || "Scheduled"}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                          No shift schedule data for the selected period.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>

            <TabsContent value="shift-changes" className="mt-4">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Request ID</TableHead>
                      <TableHead>Employee</TableHead>
                      <TableHead>Current Shift</TableHead>
                      <TableHead>Requested Shift</TableHead>
                      <TableHead>Effective Date</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-40">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shiftChangeData?.items && shiftChangeData.items.length > 0 ? (
                      shiftChangeData.items.map((req) => (
                        <TableRow key={req.id}>
                          <TableCell className="font-mono text-sm">{req.id}</TableCell>
                          <TableCell className="font-medium">{req.employee_name || "—"}</TableCell>
                          <TableCell>{req.current_shift_name || "—"}</TableCell>
                          <TableCell>{req.requested_shift_name || "—"}</TableCell>
                          <TableCell>{formatDateStr(req.effective_date)}</TableCell>
                          <TableCell className="max-w-xs truncate">{req.reason || "—"}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className={getStatusBadgeClass(req.status)}>
                              {req.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {req.status === "pending" && (
                              <div className="flex gap-1">
                                <Button size="sm" variant="default" className="h-7 text-xs" onClick={() => approveShift.mutate({ requestId: req.id })}>
                                  Approve
                                </Button>
                                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => rejectShift.mutate({ requestId: req.id, reason: prompt("Rejection reason:") || "Rejected" })}>
                                  Reject
                                </Button>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                          No shift change requests found.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              {shiftChangeData && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t">
                  <SimplePagination
                    currentPage={page}
                    totalPages={shiftChangeData.meta.pages}
                    onPageChange={setPage}
                  />
                </div>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}

function getWeeklyData(items: any[]) {
  const weeks: Record<string, { week: string; present: number; late: number; absent: number; onLeave: number; wfh: number }> = {};
  items.forEach((item) => {
    const date = new Date(item.date);
    const weekStart = new Date(date);
    weekStart.setDate(date.getDate() - date.getDay());
    const weekKey = weekStart.toISOString().split("T")[0];
    if (!weeks[weekKey]) {
      weeks[weekKey] = { week: weekKey, present: 0, late: 0, absent: 0, onLeave: 0, wfh: 0 };
    }
    switch (item.status) {
      case "present": weeks[weekKey].present++; break;
      case "late": weeks[weekKey].late++; break;
      case "absent": weeks[weekKey].absent++; break;
      case "leave": weeks[weekKey].onLeave++; break;
      case "wfh": weeks[weekKey].wfh++; break;
    }
  });
  return Object.values(weeks).sort((a, b) => a.week.localeCompare(b.week));
}

function getMonthlyData(items: any[]) {
  const months: Record<string, { month: string; present: number; late: number; absent: number; onLeave: number }> = {};
  items.forEach((item) => {
    const date = new Date(item.date);
    const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    if (!months[monthKey]) {
      months[monthKey] = { month: monthKey, present: 0, late: 0, absent: 0, onLeave: 0 };
    }
    switch (item.status) {
      case "present": months[monthKey].present++; break;
      case "late": months[monthKey].late++; break;
      case "absent": months[monthKey].absent++; break;
      case "leave": months[monthKey].onLeave++; break;
    }
  });
  return Object.values(months).sort((a, b) => a.month.localeCompare(b.month));
}

function getAvgWorkingHours(items: any[]) {
  if (items.length === 0) return "0";
  const total = items.reduce((sum, item) => sum + (item.working_hours || 0), 0);
  return (total / items.length).toFixed(1);
}

function getDepartmentAttendance(items: any[]) {
  const depts: Record<string, { department: string; present: number; late: number; absent: number }> = {};
  items.forEach((item) => {
    const dept = item.department || "Unknown";
    if (!depts[dept]) {
      depts[dept] = { department: dept, present: 0, late: 0, absent: 0 };
    }
    switch (item.status) {
      case "present": depts[dept].present++; break;
      case "late": depts[dept].late++; break;
      case "absent": depts[dept].absent++; break;
    }
  });
  return Object.values(depts);
}

function getStatusBadgeClass(status: string) {
  switch (status?.toLowerCase()) {
    case "present":
    case "approved":
    case "active":
      return statusBadgeClass("approved");
    case "late":
    case "pending":
    case "warning":
      return statusBadgeClass("warning");
    case "absent":
    case "rejected":
    case "critical":
      return statusBadgeClass("critical");
    case "leave":
    case "wfh":
    case "info":
      return statusBadgeClass("info");
    default:
      return statusBadgeClass("default");
  }
}

function MoreVertical({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="1" /><circle cx="12" cy="5" r="1" /><circle cx="12" cy="19" r="1" /></svg>;
}

