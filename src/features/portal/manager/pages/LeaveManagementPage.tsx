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
  CheckCircle2,
  X,
  Plus,
  Grid,
  List,
  MoreVertical,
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useTeamLeaveRequests, useTeamLeaveCalendar, useTeamLeaveHistory, useEmployeeLeaveBalances, useReviewLeaveRequest } from "@/hooks/useManagerApi";
import { useTeamMembers } from "@/hooks/useManagerApi";
import { formatDateStr, getTodayDateString } from "@/features/leaves/mappers";
import { statusBadgeClass } from "@/lib/status-styles";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { SimplePagination } from "@/components/ui/pagination";
import {
  DayPicker,
  WeekNumber,
} from "react-day-picker";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, addMonths, subMonths } from "date-fns";

const STATUS_CONFIG = {
  pending: { label: "Pending", class: statusBadgeClass("warning") },
  approved: { label: "Approved", class: statusBadgeClass("approved") },
  rejected: { label: "Rejected", class: statusBadgeClass("critical") },
  cancelled: { label: "Cancelled", class: statusBadgeClass("default") },
};

const LEAVE_TYPE_COLORS: Record<string, string> = {
  "Sick Leave": "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
  "Casual Leave": "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  "Vacation Leave": "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
  "Bereavement Leave": "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400",
  "Maternity Leave": "bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-400",
  "Paternity Leave": "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400",
};

export function LeaveManagementPage() {
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [searchQuery, setSearchQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [activeTab, setActiveTab] = useState<string>("requests");
  const [selectedEmployee, setSelectedEmployee] = useState<string | undefined>(undefined);
  const [calendarMonth, setCalendarMonth] = useState(new Date());

  const { data: teamMembers } = useTeamMembers({ limit: 500 });
  const employees = teamMembers?.items || [];

  const filters = useMemo(() => ({
    page,
    limit,
    search: searchQuery,
    department: departmentFilter,
    status: statusFilter || undefined,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
  }), [page, limit, searchQuery, departmentFilter, statusFilter, fromDate, toDate]);

  const { data: leaveRequests, isLoading: requestsLoading } = useTeamLeaveRequests(filters);
  const { data: leaveCalendar } = useTeamLeaveCalendar(
    startOfMonth(calendarMonth).toISOString().split("T")[0],
    endOfMonth(calendarMonth).toISOString().split("T")[0]
  );
  const { data: leaveHistory, isLoading: historyLoading } = useTeamLeaveHistory(filters);
  const { data: leaveBalances, isLoading: balancesLoading } = useEmployeeLeaveBalances(selectedEmployee || "");

  const reviewLeave = useReviewLeaveRequest();

  const departments = useMemo(() => {
    const depts = new Set<string>();
    employees.forEach((emp) => depts.add(emp.department));
    return Array.from(depts).sort();
  }, [employees]);

  const leaveTypes = useMemo(() => {
    const types = new Set<string>();
    leaveRequests?.items.forEach((req) => types.add(req.leave_type));
    leaveHistory?.items.forEach((req) => types.add(req.leave_type));
    return Array.from(types).sort();
  }, [leaveRequests?.items, leaveHistory?.items]);

  const handleExport = useCallback(async () => {
    try {
      const res = await apiInstance.get("/manager/leaves/export", {
        params: filters,
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `leave-requests-${getTodayDateString()}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success("Leave data exported successfully");
    } catch (err: any) {
      toast.error(err?.message || "Failed to export data");
    }
  }, [filters]);

  const handleReview = async (leaveId: string, status: "APPROVED" | "REJECTED", rejectionReason?: string) => {
    try {
      await reviewLeave.mutateAsync({ leaveId, status, rejectionReason });
      toast.success(status === "APPROVED" ? "Leave request approved" : "Leave request rejected");
    } catch (err: any) {
      toast.error(err?.message || "Failed to review leave request");
    }
  };

  if ((requestsLoading && activeTab === "requests") || (historyLoading && activeTab === "history")) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold">Leave Management</h1>
            <p className="text-muted-foreground">Team leave requests, calendar, and balances</p>
          </div>
        </div>
        <Card>
          <CardContent className="pt-0 p-6">
            <div className="space-y-4">
              <div className="h-10 bg-muted rounded w-1/4 animate-pulse" />
              <div className="h-10 bg-muted rounded w-1/2 animate-pulse" />
              <div className="h-64 bg-muted rounded animate-pulse" />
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
          <h1 className="font-display text-2xl font-semibold">Leave Management</h1>
          <p className="text-muted-foreground">Team leave requests, calendar, and balances</p>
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
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="requests">Leave Requests</TabsTrigger>
              <TabsTrigger value="calendar">Leave Calendar</TabsTrigger>
              <TabsTrigger value="history">Leave History</TabsTrigger>
              <TabsTrigger value="balances">Leave Balances</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent className="pt-0">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsContent value="requests" className="mt-4">
              <div className="flex flex-col sm:flex-row gap-4 mb-4">
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by name, type, reason..."
                    value={searchQuery}
                    onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
                    className="pl-10"
                  />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Select value={departmentFilter} onValueChange={(v) => { setDepartmentFilter(v); setPage(1); }}>
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="All Departments" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">All Departments</SelectItem>
                      {departments.map((dept) => <SelectItem key={dept} value={dept}>{dept}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
                    <SelectTrigger className="w-[140px]">
                      <SelectValue placeholder="All Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">All Status</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                      <SelectItem value="rejected">Rejected</SelectItem>
                      <SelectItem value="cancelled">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={fromDate} onValueChange={(v) => { setFromDate(v); setPage(1); }}>
                    <SelectTrigger className="w-[140px]">
                      <SelectValue placeholder="From Date" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">All Dates</SelectItem>
                      {["Last 7 days", "Last 30 days", "This Month", "Last Month"].map((opt) => (
                        <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Leave Type</TableHead>
                      <TableHead>From</TableHead>
                      <TableHead>To</TableHead>
                      <TableHead>Days</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Applied</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-40">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {leaveRequests?.items && leaveRequests.items.length > 0 ? (
                      leaveRequests.items.map((req) => {
                        const statusCfg = STATUS_CONFIG[req.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.pending;
                        const typeColor = LEAVE_TYPE_COLORS[req.leave_type] || "bg-muted text-muted-foreground";
                        return (
                          <TableRow key={req.id}>
                            <TableCell className="font-medium">{req.employee_name}</TableCell>
                            <TableCell className="text-muted-foreground">{req.department}</TableCell>
                            <TableCell>
                              <Badge className={typeColor}>{req.leave_type}</Badge>
                            </TableCell>
                            <TableCell>{formatDateStr(req.start_date)}</TableCell>
                            <TableCell>{formatDateStr(req.end_date)}</TableCell>
                            <TableCell>{req.total_days}</TableCell>
                            <TableCell className="max-w-xs truncate">{req.reason}</TableCell>
                            <TableCell className="text-muted-foreground">{formatDateStr(req.created_at)}</TableCell>
                            <TableCell>
                              <Badge variant="outline" className={statusCfg.class}>{statusCfg.label}</Badge>
                            </TableCell>
                            <TableCell>
                              {req.status === "pending" && (
                                <div className="flex gap-1">
                                  <Button size="sm" variant="default" className="h-7 text-xs" onClick={() => handleReview(req.id, "APPROVED")}>
                                    <CheckCircle2 className="mr-1 h-3 w-3" /> Approve
                                  </Button>
                                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => {
                                    const reason = prompt("Rejection reason (required):");
                                    if (reason) handleReview(req.id, "REJECTED", reason);
                                  }}>
                                    <X className="mr-1 h-3 w-3" /> Reject
                                  </Button>
                                </div>
                              )}
                              {req.status !== "pending" && (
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
                                    {req.status === "approved" && new Date(req.start_date) > new Date() && (
                                      <DropdownMenuSeparator />
                                    )}
                                    {req.status === "approved" && new Date(req.start_date) > new Date() && (
                                      <DropdownMenuItem onClick={() => handleReview(req.id, "REJECTED", prompt("Rejection reason:") || "Cancelled")}>
                                        Cancel Approval
                                      </DropdownMenuItem>
                                    )}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    ) : (
                      <TableRow>
                        <TableCell colSpan={10} className="text-center py-8 text-muted-foreground">
                          No leave requests found.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              {leaveRequests && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t">
                  <div className="text-sm text-muted-foreground">
                    Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, leaveRequests.meta.total)} of {leaveRequests.meta.total} requests
                  </div>
                  <SimplePagination currentPage={page} totalPages={leaveRequests.meta.pages} onPageChange={setPage} />
                </div>
              )}
            </TabsContent>

            <TabsContent value="calendar" className="mt-4">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-4">
                  <Button variant="outline" size="icon" onClick={() => setCalendarMonth(subMonths(calendarMonth, 1))}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <h3 className="font-semibold text-lg">{format(calendarMonth, "MMMM yyyy")}</h3>
                  <Button variant="outline" size="icon" onClick={() => setCalendarMonth(addMonths(calendarMonth, 1))}>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="bg-red-100 text-red-800">Sick</Badge>
                  <Badge variant="outline" className="bg-blue-100 text-blue-800">Casual</Badge>
                  <Badge variant="outline" className="bg-green-100 text-green-800">Vacation</Badge>
                  <Badge variant="outline" className="bg-purple-100 text-purple-800">Bereavement</Badge>
                </div>
              </div>
              <div className="rounded-lg border border-border overflow-hidden">
                <DayPicker
                  month={calendarMonth}
                  numberOfMonths={1}
                  showWeekNumber
                  classNames={{
                    month: "p-4",
                    month_grid: "gap-0.5",
                    day: "h-10 w-10 p-1",
                    day_button: "h-full w-full rounded-none border-0 hover:bg-accent focus:bg-accent focus:ring-0",
                    today_button: "bg-primary/10 font-semibold",
                    outside_day: "text-muted-foreground/50",
                    week_number: "text-muted-foreground text-xs p-2",
                    day_button: "h-full w-full rounded-none border-0 hover:bg-accent focus:bg-accent focus:ring-0",
                  }}
                >
                  {({ date, dateUtils }: { date: Date; dateUtils: { format: (date: Date, format: string) => string } }) => {
                    const events = leaveCalendar?.events.filter((e) =>
                      isSameDay(new Date(e.startDate), date) || isSameDay(new Date(e.endDate), date)
                    ) || [];
                    const isToday = isSameDay(date, new Date());
                    return (
                      <div className="relative h-full flex flex-col">
                        <span className={cn(
                          "flex h-full w-full items-center justify-center text-sm",
                          isToday && "font-semibold text-primary"
                        )}>
                          {dateUtils.format(date, "d")}
                        </span>
                        {events.length > 0 && (
                          <div className="flex-1 overflow-hidden space-y-0.5 mt-1">
                            {events.slice(0, 3).map((event) => (
                              <div
                                key={event.id}
                                className={cn(
                                  "text-[10px] px-1 py-0.5 rounded truncate",
                                  LEAVE_TYPE_COLORS[event.type] || "bg-muted"
                                )}
                              >
                                {event.employeeName}: {event.type}
                              </div>
                            ))}
                            {events.length > 3 && (
                              <div className="text-[10px] text-center text-muted-foreground">
                                +{events.length - 3} more
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  }}
                </DayPicker>
              </div>
            </TabsContent>

            <TabsContent value="history" className="mt-4">
              <div className="flex flex-col sm:flex-row gap-4 mb-4">
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search history..."
                    value={searchQuery}
                    onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
                    className="pl-10"
                  />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Select value={departmentFilter} onValueChange={(v) => { setDepartmentFilter(v); setPage(1); }}>
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="All Departments" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">All Departments</SelectItem>
                      {departments.map((dept) => <SelectItem key={dept} value={dept}>{dept}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
                    <SelectTrigger className="w-[140px]">
                      <SelectValue placeholder="All Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">All Status</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                      <SelectItem value="rejected">Rejected</SelectItem>
                      <SelectItem value="cancelled">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Leave Type</TableHead>
                      <TableHead>From</TableHead>
                      <TableHead>To</TableHead>
                      <TableHead>Days</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Reviewed By</TableHead>
                      <TableHead>Reviewed At</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {leaveHistory?.items && leaveHistory.items.length > 0 ? (
                      leaveHistory.items.map((req) => {
                        const statusCfg = STATUS_CONFIG[req.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.pending;
                        const typeColor = LEAVE_TYPE_COLORS[req.leave_type] || "bg-muted text-muted-foreground";
                        return (
                          <TableRow key={req.id}>
                            <TableCell className="font-medium">{req.employee_name}</TableCell>
                            <TableCell className="text-muted-foreground">{req.department}</TableCell>
                            <TableCell><Badge className={typeColor}>{req.leave_type}</Badge></TableCell>
                            <TableCell>{formatDateStr(req.start_date)}</TableCell>
                            <TableCell>{formatDateStr(req.end_date)}</TableCell>
                            <TableCell>{req.total_days}</TableCell>
                            <TableCell className="max-w-xs truncate">{req.reason}</TableCell>
                            <TableCell><Badge variant="outline" className={statusCfg.class}>{statusCfg.label}</Badge></TableCell>
                            <TableCell className="text-muted-foreground">{req.reviewed_by || "—"}</TableCell>
                            <TableCell className="text-muted-foreground">{req.reviewed_at ? formatDateStr(req.reviewed_at) : "—"}</TableCell>
                          </TableRow>
                        );
                      })
                    ) : (
                      <TableRow>
                        <TableCell colSpan={11} className="text-center py-8 text-muted-foreground">
                          No leave history found.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              {leaveHistory && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t">
                  <SimplePagination currentPage={page} totalPages={leaveHistory.meta.pages} onPageChange={setPage} />
                </div>
              )}
            </TabsContent>

            <TabsContent value="balances" className="mt-4">
              <div className="flex items-center gap-4 mb-4">
                <Select value={selectedEmployee} onValueChange={setSelectedEmployee}>
                  <SelectTrigger className="w-[300px]">
                    <SelectValue placeholder="Select employee to view balances" />
                  </SelectTrigger>
                  <SelectContent>
                    {employees.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id}>
                        {emp.name} ({emp.employeeId}) - {emp.department}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedEmployee && balancesLoading && <span className="text-sm text-muted-foreground">Loading...</span>}
              </div>

              {selectedEmployee && !balancesLoading && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {leaveBalances && leaveBalances.length > 0 ? (
                    leaveBalances.map((balance) => (
                      <Card key={balance.leave_type} className="p-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-muted-foreground">{balance.leave_type}</p>
                            <p className="font-display text-3xl font-semibold">{balance.remaining_days}</p>
                            <p className="text-xs text-muted-foreground">Remaining</p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm text-muted-foreground">Total: {balance.total_days}</p>
                            <p className="text-sm text-muted-foreground">Used: {balance.used_days}</p>
                            {balance.pending_days !== undefined && (
                              <p className="text-sm text-amber-600">Pending: {balance.pending_days}</p>
                            )}
                          </div>
                        </div>
                        <div className="mt-3 h-2 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full bg-primary rounded-full transition-all"
                            style={{ width: `${balance.total_days > 0 ? (balance.remaining_days / balance.total_days) * 100 : 0}%` }}
                          />
                        </div>
                      </Card>
                    ))
                  ) : (
                    <div className="col-span-full text-center py-8 text-muted-foreground">
                      No leave balance data available.
                    </div>
                  )}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}

function Search({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" /></svg>;
}

function MoreVertical({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="1" /><circle cx="12" cy="5" r="1" /><circle cx="12" cy="19" r="1" /></svg>;
}