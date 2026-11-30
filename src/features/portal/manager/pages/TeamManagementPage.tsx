import { Link, useSearch } from "@tanstack/react-router";
import { useState, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Filter,
  ChevronDown,
  ChevronRight,
  UserPlus,
  Download,
  Eye,
  Mail,
  Phone,
  MapPin,
  Briefcase,
  Calendar,
  MoreVertical,
  X,
  ArrowLeft,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useTeamMembers, useTeamMember } from "@/hooks/useManagerApi";
import { useTeamHierarchy } from "@/hooks/useManagerApi";
import { useAurix } from "@/lib/aurix-store";
import { cn } from "@/lib/utils";
import { formatDateStr } from "@/features/leaves/mappers";
import { statusBadgeClass } from "@/lib/status-styles";
import { Skeleton } from "@/components/ui/skeleton";
import { SimplePagination } from "@/components/ui/pagination";

const STATUS_CONFIG = {
  present: { label: "Present", class: statusBadgeClass("active") },
  absent: { label: "Absent", class: statusBadgeClass("critical") },
  leave: { label: "On Leave", class: statusBadgeClass("warning") },
  wfh: { label: "WFH", class: statusBadgeClass("info") },
  late: { label: "Late", class: statusBadgeClass("warning") },
  active: { label: "Active", class: statusBadgeClass("active") },
  inactive: { label: "Inactive", class: statusBadgeClass("critical") },
  probation: { label: "Probation", class: statusBadgeClass("warning") },
  on_leave: { label: "On Leave", class: statusBadgeClass("warning") },
};

const EMPLOYMENT_STATUS_CONFIG: Record<string, { label: string; class: string }> = {
  active: { label: "Active", class: statusBadgeClass("active") },
  inactive: { label: "Inactive", class: statusBadgeClass("critical") },
  probation: { label: "Probation", class: statusBadgeClass("warning") },
  confirmed: { label: "Confirmed", class: statusBadgeClass("approved") },
  notice_period: { label: "Notice Period", class: statusBadgeClass("warning") },
  terminated: { label: "Terminated", class: statusBadgeClass("critical") },
};

function getInitials(name: string) {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export function TeamManagementPage() {
  const search = useSearch({ from: "/dashboard/manager/team", strict: false });
  const [page, setPage] = useState(search.page ? Number(search.page) : 1);
  const [limit] = useState(20);
  const [searchQuery, setSearchQuery] = useState(search.search || "");
  const [departmentFilter, setDepartmentFilter] = useState(search.departmentId || "");
  const [statusFilter, setStatusFilter] = useState(search.status || "");
  const [sortField, setSortField] = useState<"name" | "department" | "designation" | "joiningDate" | "status">("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [selectedEmployee, setSelectedEmployee] = useState<string | null>(null);
  const [detailView, setDetailView] = useState<"profile" | "hierarchy" | null>(null);
  const queryClient = useQueryClient();
  const ws = useAurix();

  const { data: teamData, isLoading, error, refetch } = useTeamMembers({
    page,
    limit,
    search: searchQuery,
    departmentId: departmentFilter,
    status: statusFilter,
  });

  const { data: hierarchyData } = useTeamHierarchy();

  const departments = useMemo(() => {
    const depts = new Set<string>();
    teamData?.items.forEach((emp) => depts.add(emp.department));
    return Array.from(depts).sort();
  }, [teamData?.items]);

  const handleSearch = useCallback((value: string) => {
    setSearchQuery(value);
    setPage(1);
  }, []);

  const handleFilterChange = useCallback(() => {
    setPage(1);
  }, []);

  const handleSort = useCallback((field: typeof sortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  }, [sortField]);

  const sortedItems = useMemo(() => {
    if (!teamData?.items) return [];
    return [...teamData.items].sort((a, b) => {
      const aVal = a[sortField];
      const bVal = b[sortField];
      if (aVal < bVal) return sortDir === "asc" ? -1 : 1;
      if (aVal > bVal) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [teamData?.items, sortField, sortDir]);

  const exportData = useCallback(async () => {
    try {
      const res = await api.get("/manager/team/export", {
        params: { search: searchQuery, department_id: departmentFilter, status: statusFilter },
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `team-members-${new Date().toISOString().split("T")[0]}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success("Team data exported successfully");
    } catch (err: any) {
      toast.error(err?.message || "Failed to export data");
    }
  }, [searchQuery, departmentFilter, statusFilter]);

  if (isLoading && !teamData) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold">My Team</h1>
            <p className="text-muted-foreground">Team directory and employee management</p>
          </div>
        </div>
        <Card>
          <CardContent className="pt-0">
            <div className="space-y-4">
              <div className="h-10 bg-muted rounded w-1/4 animate-pulse" />
              <div className="h-10 bg-muted rounded w-1/2 animate-pulse" />
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-16 bg-muted rounded animate-pulse" />
              ))}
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
          <h1 className="font-display text-2xl font-semibold">My Team</h1>
          <p className="text-muted-foreground">Team directory and employee management</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={exportData} className="gap-2">
            <Download className="h-4 w-4" />
            Export
          </Button>
          <Button className="gap-2" onClick={() => setSelectedEmployee(null) && setDetailView("profile")}>
            <UserPlus className="h-4 w-4" />
            Add Member
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, email, employee ID..."
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex items-center gap-2">
              <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Departments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Departments</SelectItem>
                  {departments.map((dept) => (
                    <SelectItem key={dept} value={dept}>
                      {dept}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[160px]">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Status</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="probation">Probation</SelectItem>
                  <SelectItem value="on_leave">On Leave</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {error && (
            <div className="p-4 text-center text-destructive">
              Failed to load team data: {error.message} <Button variant="link" size="sm" onClick={() => refetch()}>Retry</Button>
            </div>
          )}
          {!error && (!teamData?.items || teamData.items.length === 0) && (
            <div className="py-12 text-center">
              <Users className="mx-auto mb-3 h-12 w-12 text-muted-foreground" />
              <h3 className="font-medium text-lg">No team members found</h3>
              <p className="text-muted-foreground mt-1">Your team directory is empty.</p>
            </div>
          )}
          {teamData?.items && teamData.items.length > 0 && (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="cursor-pointer" onClick={() => handleSort("name")}>
                      <div className="flex items-center gap-1">
                        Employee
                        {sortField === "name" && (sortDir === "asc" ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />)}
                      </div>
                    </TableHead>
                    <TableHead className="cursor-pointer" onClick={() => handleSort("employeeId")}>Employee ID</TableHead>
                    <TableHead className="cursor-pointer" onClick={() => handleSort("department")}>
                      <div className="flex items-center gap-1">
                        Department
                        {sortField === "department" && (sortDir === "asc" ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />)}
                      </div>
                    </TableHead>
                    <TableHead className="cursor-pointer" onClick={() => handleSort("designation")}>
                      <div className="flex items-center gap-1">
                        Designation
                        {sortField === "designation" && (sortDir === "asc" ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />)}
                      </div>
                    </TableHead>
                    <TableHead>Reporting Manager</TableHead>
                    <TableHead className="cursor-pointer" onClick={() => handleSort("status")}>
                      <div className="flex items-center gap-1">
                        Status
                        {sortField === "status" && (sortDir === "asc" ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />)}
                      </div>
                    </TableHead>
                    <TableHead>Attendance</TableHead>
                    <TableHead className="w-40">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedItems.map((emp) => {
                    const statusCfg = STATUS_CONFIG[emp.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.active;
                    const empStatusCfg = EMPLOYMENT_STATUS_CONFIG[emp.employmentStatus] || EMPLOYMENT_STATUS_CONFIG.active;
                    return (
                      <TableRow key={emp.id}>
                        <TableCell className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-medium">
                            {emp.avatar || getInitials(emp.name)}
                          </div>
                          <div>
                            <div className="font-medium">{emp.name}</div>
                            <div className="text-xs text-muted-foreground">{emp.email}</div>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-sm">{emp.employeeId}</TableCell>
                        <TableCell>{emp.department}</TableCell>
                        <TableCell>{emp.designation}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{emp.reportingManager || "—"}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={statusCfg.class}>
                            {empStatusCfg.label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={statusCfg.class}>
                            {statusCfg.label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                              <DropdownMenuItem onClick={() => { setSelectedEmployee(emp.id); setDetailView("profile"); }}>
                                <Eye className="mr-2 h-4 w-4" /> View Profile
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => { setSelectedEmployee(emp.id); setDetailView("hierarchy"); }}>
                                <Briefcase className="mr-2 h-4 w-4" /> Reporting Hierarchy
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onClick={() => window.open(`mailto:${emp.email}`)}>
                                <Mail className="mr-2 h-4 w-4" /> Send Email
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => window.open(`tel:${emp.phone}`)}>
                                <Phone className="mr-2 h-4 w-4" /> Call
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => window.open(`https://maps.google.com/?q=${emp.address}`)}>
                                <MapPin className="mr-2 h-4 w-4" /> View Location
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          {teamData && (
            <div className="flex items-center justify-between p-4 border-t">
              <div className="text-sm text-muted-foreground">
                Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, teamData.meta.total)} of {teamData.meta.total} members
              </div>
              <SimplePagination
                currentPage={page}
                totalPages={teamData.meta.totalPages}
                onPageChange={setPage}
                showPageNumbers
                maxPageNumbers={5}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <AnimatePresence mode="wait">
        {selectedEmployee && detailView && (
          <motion.div
            key={`${selectedEmployee}-${detailView}`}
            initial={{ opacity: 0, x: 300 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 300 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4"
            onClick={() => { setSelectedEmployee(null); setDetailView(null); }}
          >
            <motion.div
              className="w-full max-w-4xl max-h-[90vh] bg-card rounded-2xl border border-border shadow-xl overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between p-4 border-b">
                <DialogTitle className="text-lg font-semibold">
                  {detailView === "profile" ? "Employee Profile" : "Reporting Hierarchy"}
                </DialogTitle>
                <Button variant="ghost" size="icon" onClick={() => { setSelectedEmployee(null); setDetailView(null); }}>
                  <X className="h-5 w-5" />
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto p-4">
                {detailView === "profile" && <EmployeeProfileDrawer employeeId={selectedEmployee} onClose={() => { setSelectedEmployee(null); setDetailView(null); }} />}
                {detailView === "hierarchy" && <EmployeeHierarchyDrawer employeeId={selectedEmployee} hierarchyData={hierarchyData} onClose={() => { setSelectedEmployee(null); setDetailView(null); }} />}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function EmployeeProfileDrawer({ employeeId, onClose }: { employeeId: string; onClose: () => void }) {
  const { data: employee, isLoading } = useTeamMember(employeeId);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-32 bg-muted rounded animate-pulse" />
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-10 bg-muted rounded animate-pulse" />
        ))}
      </div>
    );
  }

  if (!employee) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        Employee not found.
      </div>
    );
  }

  const statusCfg = STATUS_CONFIG[employee.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.active;
  const empStatusCfg = EMPLOYMENT_STATUS_CONFIG[employee.employmentStatus] || EMPLOYMENT_STATUS_CONFIG.active;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4 p-4 bg-muted/50 rounded-xl">
        <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center text-primary text-2xl font-bold">
          {employee.avatar || getInitials(employee.name)}
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="font-display text-xl font-semibold">{employee.name}</h2>
            <Badge variant="outline" className={statusCfg.class}>{statusCfg.label}</Badge>
            <Badge variant="outline" className={empStatusCfg.class}>{empStatusCfg.label}</Badge>
          </div>
          <div className="text-muted-foreground text-sm">{employee.designation} · {employee.department}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-3">
          <h3 className="font-medium text-sm uppercase tracking-wider text-muted-foreground">Contact Information</h3>
          <div className="space-y-2">
            <div className="flex items-center gap-3 text-sm">
              <Mail className="h-4 w-4 text-muted-foreground" />
              <span>{employee.email}</span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Phone className="h-4 w-4 text-muted-foreground" />
              <span>{employee.phone}</span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <span>{employee.address || "Not provided"}</span>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="font-medium text-sm uppercase tracking-wider text-muted-foreground">Employment Details</h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Employee ID</span>
              <span className="font-medium font-mono">{employee.employeeId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Joining Date</span>
              <span>{formatDateStr(employee.joinDate)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Reporting Manager</span>
              <span>{employee.reportingManager || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Work Location</span>
              <span className="capitalize">{employee.location}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Performance Score</span>
              <span className="font-medium">{employee.performanceScore || "—"}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="font-medium text-sm uppercase tracking-wider text-muted-foreground">Attendance Summary</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-3 rounded-lg bg-muted/50 text-center">
            <div className="font-display text-2xl font-semibold text-emerald-600">{employee.attendanceSummary?.present || 0}</div>
            <div className="text-xs text-muted-foreground">Present</div>
          </div>
          <div className="p-3 rounded-lg bg-muted/50 text-center">
            <div className="font-display text-2xl font-semibold text-amber-600">{employee.attendanceSummary?.late || 0}</div>
            <div className="text-xs text-muted-foreground">Late</div>
          </div>
          <div className="p-3 rounded-lg bg-muted/50 text-center">
            <div className="font-display text-2xl font-semibold text-destructive">{employee.attendanceSummary?.absent || 0}</div>
            <div className="text-xs text-muted-foreground">Absent</div>
          </div>
          <div className="p-3 rounded-lg bg-muted/50 text-center">
            <div className="font-display text-2xl font-semibold text-blue-600">{employee.attendanceSummary?.leave || 0}</div>
            <div className="text-xs text-muted-foreground">On Leave</div>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="font-medium text-sm uppercase tracking-wider text-muted-foreground">Leave Balance</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-3 rounded-lg bg-muted/50">
            <div className="text-xs text-muted-foreground">Annual Leave</div>
            <div className="font-display text-xl font-semibold">{employee.leaveBalance?.annual || 0} days</div>
          </div>
          <div className="p-3 rounded-lg bg-muted/50">
            <div className="text-xs text-muted-foreground">Sick Leave</div>
            <div className="font-display text-xl font-semibold">{employee.leaveBalance?.sick || 0} days</div>
          </div>
          <div className="p-3 rounded-lg bg-muted/50">
            <div className="text-xs text-muted-foreground">Casual Leave</div>
            <div className="font-display text-xl font-semibold">{employee.leaveBalance?.casual || 0} days</div>
          </div>
        </div>
      </div>

      <div className="pt-4 border-t flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Close</Button>
      </div>
    </div>
  );
}

function EmployeeHierarchyDrawer({ employeeId, hierarchyData, onClose }: { employeeId: string; hierarchyData: any; onClose: () => void }) {
  const findEmployee = (nodes: any[], id: string): any => {
    for (const node of nodes) {
      if (node.id === id || node.employee_id === id) return node;
      if (node.children) {
        const found = findEmployee(node.children, id);
        if (found) return found;
      }
    }
    return null;
  };

  const employee = hierarchyData ? findEmployee(hierarchyData, employeeId) : null;

  if (!employee) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        Hierarchy data not available for this employee.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="p-4 bg-muted/50 rounded-xl">
        <h2 className="font-display text-lg font-semibold">{employee.first_name} {employee.last_name}</h2>
        <p className="text-muted-foreground text-sm">{employee.designation} · {employee.department}</p>
      </div>

      <div className="space-y-4">
        {employee.reporting_to && (
          <div className="p-4 border border-border rounded-xl bg-card">
            <h3 className="font-medium text-sm uppercase tracking-wider text-muted-foreground mb-2">Reports To</h3>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-medium">
                {(employee.reporting_manager_name || "M").split(" ").map((n: string) => n[0]).join("")}
              </div>
              <div>
                <div className="font-medium">{employee.reporting_manager_name}</div>
                <div className="text-sm text-muted-foreground">Manager</div>
              </div>
            </div>
          </div>
        )}

        {employee.children && employee.children.length > 0 && (
          <div>
            <h3 className="font-medium text-sm uppercase tracking-wider text-muted-foreground mb-2">Direct Reports ({employee.children.length})</h3>
            <div className="space-y-2">
              {employee.children.map((child: any) => (
                <div key={child.id} className="p-3 border border-border rounded-lg bg-card flex items-center gap-3">
                  <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-medium text-sm">
                    {(child.first_name || "E")[0]}{(child.last_name || "")[0]}
                  </div>
                  <div className="flex-1">
                    <div className="font-medium">{child.first_name} {child.last_name}</div>
                    <div className="text-sm text-muted-foreground">{child.designation} · {child.department}</div>
                  </div>
                  <Badge variant="outline" className={STATUS_CONFIG[child.status as keyof typeof STATUS_CONFIG]?.class || STATUS_CONFIG.active.class}>
                    {STATUS_CONFIG[child.status as keyof typeof STATUS_CONFIG]?.label || "Active"}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}

        {!employee.children || employee.children.length === 0 ? (
          <div className="p-4 border border-border rounded-lg bg-card text-center text-muted-foreground">
            No direct reports.
          </div>
        ) : null}
      </div>

      <div className="pt-4 border-t flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Close</Button>
      </div>
    </div>
  );
}

function ChevronUp({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="18 15 12 9 6 15" /></svg>;
}

function Users({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
}
