import { useState, useMemo } from "react";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Sun,
  Moon,
  Loader2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { useAurix } from "@/lib/aurix-store";
import { toLocalISODate, formatDateOnly } from "@/lib/datetime";
import { useEmployeeShiftOptionsQuery } from "@/features/attendance/shifts/hooks/useShifts";
import { toast } from "sonner";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRoster, useUpdateRoster, useTeamMembers } from "@/hooks/useManagerApi";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, isSameMonth, addMonths, subMonths, startOfWeek, endOfWeek, addWeeks, subWeeks } from "date-fns";
import { cn } from "@/lib/utils";

const SHIFT_TYPE_COLORS: Record<string, { bg: string; text: string; icon: React.ReactNode }> = {
  morning: { bg: "bg-yellow-100 dark:bg-yellow-900/30", text: "text-yellow-800 dark:text-yellow-400", icon: <Sun className="h-3 w-3" /> },
  evening: { bg: "bg-orange-100 dark:bg-orange-900/30", text: "text-orange-800 dark:text-orange-400", icon: <Clock className="h-3 w-3" /> },
  night: { bg: "bg-blue-100 dark:bg-blue-900/30", text: "text-blue-800 dark:text-blue-400", icon: <Moon className="h-3 w-3" /> },
  off: { bg: "bg-gray-100 dark:bg-gray-800/30", text: "text-gray-600 dark:text-gray-400", icon: <span className="text-xs">OFF</span> },
};

export function RosterPage() {
  const { company } = useAurix();
  const companyTz = company?.timezone;
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<"month" | "week">("week");
  const [departmentFilter, setDepartmentFilter] = useState("__all__");
  const [selectedAssignment, setSelectedAssignment] = useState<any>(null);

  const { data: teamMembers } = useTeamMembers({ limit: 500 });
  const employees = teamMembers?.items || [];
  const { data: shiftOptions } = useEmployeeShiftOptionsQuery();

  const departments = useMemo(() => {
    const depts = new Set<string>();
    employees.forEach((emp) => { if (emp.department) depts.add(emp.department); });
    return Array.from(depts).sort();
  }, [employees]);

  const activeDepartmentFilter = departmentFilter === "__all__" ? "" : departmentFilter;

  const filteredEmployees = useMemo(() => {
    if (!activeDepartmentFilter) return employees;
    return employees.filter((emp) => emp.department === activeDepartmentFilter);
  }, [employees, activeDepartmentFilter]);

  const startDate = useMemo(() => {
    if (viewMode === "month") return startOfMonth(currentDate);
    return startOfWeek(currentDate, { weekStartsOn: 1 });
  }, [currentDate, viewMode]);

  const endDate = useMemo(() => {
    if (viewMode === "month") return endOfMonth(currentDate);
    return endOfWeek(currentDate, { weekStartsOn: 1 });
  }, [currentDate, viewMode]);

  const { data: rosterData, isLoading, isError, error, refetch } = useRoster({
    startDate: toLocalISODate(startDate, companyTz),
    endDate: toLocalISODate(endDate, companyTz),
    departmentId: activeDepartmentFilter || undefined,
  });
  const updateRoster = useUpdateRoster();

  const rosterByEmployee = useMemo(() => {
    const map: Record<string, Record<string, any>> = {};
    rosterData?.forEach((assignment) => {
      if (!map[assignment.employee_id]) map[assignment.employee_id] = {};
      map[assignment.employee_id][assignment.date] = assignment;
    });
    return map;
  }, [rosterData]);

  const shifts = useMemo(() => {
    const shiftSet = new Set<string>();
    rosterData?.forEach((a) => shiftSet.add(a.shift_name));
    return Array.from(shiftSet).sort();
  }, [rosterData]);

  const navigate = (direction: "prev" | "next") => {
    setCurrentDate((prev) => {
      if (viewMode === "month") return direction === "next" ? addMonths(prev, 1) : subMonths(prev, 1);
      return direction === "next" ? addWeeks(prev, 1) : subWeeks(prev, 1);
    });
  };

  const goToToday = () => setCurrentDate(new Date());

  const handleAssignShift = async (employeeId: string, date: string, shiftId: string) => {
    try {
      await updateRoster.mutateAsync({ employeeId, date, shiftId });
      toast.success("Shift assigned successfully");
    } catch (err: any) {
      toast.error(err?.message || "Failed to assign shift");
    }
  };

  if (isLoading && !rosterData) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold">Roster Management</h1>
            <p className="text-muted-foreground">Manage team shift schedules and assignments</p>
          </div>
        </div>
        <Card>
          <CardContent className="pt-0 p-6">
            <div className="h-96 bg-muted rounded-xl border border-border animate-pulse" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Roster Management</h1>
          <p className="text-muted-foreground">Manage team shift schedules and assignments</p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="All Departments" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All Departments</SelectItem>
              {departments.map((dept) => <SelectItem key={dept} value={dept}>{dept}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={() => navigate("prev")}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="flex items-center gap-4 px-4">
                <h3 className="font-semibold text-lg min-w-[200px] text-center">
                  {viewMode === "month" && format(currentDate, "MMMM yyyy")}
                  {viewMode === "week" && `${format(startOfWeek(currentDate, { weekStartsOn: 1 }), "MMM d")} - ${format(endOfWeek(currentDate, { weekStartsOn: 1 }), "MMM d, yyyy")}`}
                </h3>
              </div>
              <Button variant="outline" size="icon" onClick={() => navigate("next")}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" onClick={goToToday} className="ml-auto">
                <Calendar className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as "week" | "month")}>
                <TabsList>
                  <TabsTrigger value="week">Week</TabsTrigger>
                  <TabsTrigger value="month">Month</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {isError ? (
            <div className="flex flex-col items-center justify-center p-10 text-center gap-2">
              <AlertCircle className="h-6 w-6 text-destructive" />
              <p className="text-sm text-destructive">{error instanceof Error ? error.message : "Failed to load team roster"}</p>
              <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-1.5 text-xs">
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </Button>
            </div>
          ) : (
            <>
              {viewMode === "week" && <WeekRosterView
                currentDate={currentDate}
                employees={filteredEmployees}
                rosterByEmployee={rosterByEmployee}
                onSelectAssignment={setSelectedAssignment}
              />}
              {viewMode === "month" && <MonthRosterView
                currentDate={currentDate}
                employees={filteredEmployees}
                rosterByEmployee={rosterByEmployee}
                onSelectAssignment={setSelectedAssignment}
              />}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedAssignment} onOpenChange={(open) => !open && setSelectedAssignment(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Shift</DialogTitle>
            <DialogDescription>{selectedAssignment?.employee_name} - {formatDateStr(selectedAssignment?.date)}</DialogDescription>
          </DialogHeader>
          <div className="p-4 space-y-4">
            <Select
              value={selectedAssignment?.shift_id || ""}
              onValueChange={(v) => {
                const chosen = shiftOptions?.find((opt) => opt.id === v);
                setSelectedAssignment((prev: any) => ({
                  ...prev,
                  shift_id: v,
                  shift_name: chosen?.name || (v === "off" ? "Off" : v),
                }));
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select shift" />
              </SelectTrigger>
              <SelectContent>
                {(shiftOptions ?? []).map((opt) => (
                  <SelectItem key={opt.id} value={opt.id}>
                    {opt.name} ({opt.start_time} – {opt.end_time})
                  </SelectItem>
                ))}
                {(!shiftOptions || shiftOptions.length === 0) &&
                  shifts.map((shift) => <SelectItem key={shift} value={shift}>{shift}</SelectItem>)}
                <SelectItem value="off">Off</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex justify-end gap-2 pt-4 border-t">
              <Button variant="outline" onClick={() => setSelectedAssignment(null)} disabled={updateRoster.isPending}>Cancel</Button>
              <Button
                disabled={!selectedAssignment?.shift_id || updateRoster.isPending}
                onClick={() => {
                  handleAssignShift(selectedAssignment.employee_id, selectedAssignment.date, selectedAssignment.shift_id);
                  setSelectedAssignment(null);
                }}
                className="gap-1.5"
              >
                {updateRoster.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Assign
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function WeekRosterView({ currentDate, employees, rosterByEmployee, onSelectAssignment }: {
  currentDate: Date;
  employees: any[];
  rosterByEmployee: Record<string, Record<string, any>>;
  onSelectAssignment: (assignment: any) => void;
}) {
  const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(currentDate, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: weekStart, end: weekEnd });
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse min-w-[800px]">
        <thead>
          <tr className="border-b border-border">
            <th className="w-48 p-2 text-left text-xs font-medium text-muted-foreground border-r border-border sticky left-0 bg-card z-10">Employee</th>
            {days.map((day) => (
              <th key={format(day, "yyyy-MM-dd")} className={cn(
                "p-2 text-center text-sm font-medium border-r border-border sticky top-0 bg-card z-10",
                isSameDay(day, today) && "bg-primary/10 text-primary"
              )}>
                <div className="text-xs text-muted-foreground">{format(day, "EEE")}</div>
                <div className="font-semibold">{format(day, "d")}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {employees.map((emp) => (
            <tr key={emp.id} className="border-b border-border/50">
              <td className="w-48 p-2 sticky left-0 bg-card z-10 border-r border-border">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary text-sm font-medium">
                    {emp.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
                  </div>
                  <div>
                    <div className="font-medium text-sm">{emp.name}</div>
                    <div className="text-xs text-muted-foreground">{emp.designation}</div>
                  </div>
                </div>
              </td>
              {days.map((day) => {
                const dayKey = format(day, "yyyy-MM-dd");
                const assignment = rosterByEmployee[emp.id]?.[dayKey];
                const shiftType = assignment?.shift_type || "off";
                const shiftConfig = SHIFT_TYPE_COLORS[shiftType] || SHIFT_TYPE_COLORS.off;
                return (
                  <td key={dayKey} className="p-1 border-r border-border" style={{ minWidth: "80px" }}>
                    {assignment ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className={cn("w-full h-8 py-0.5 text-xs", shiftConfig.bg, shiftConfig.text)}
                        onClick={() => onSelectAssignment({ ...assignment, employee_id: emp.id, employee_name: emp.name, date: dayKey })}
                      >
                        {shiftConfig.icon}
                        {assignment.shift_name || shiftType}
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="w-full h-8 py-0.5 text-xs text-muted-foreground"
                        onClick={() => onSelectAssignment({ employee_id: emp.id, employee_name: emp.name, date: dayKey, shift_id: "", shift_name: "", shift_type: "off" })}
                      >
                        + Assign
                      </Button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MonthRosterView({ currentDate, employees, rosterByEmployee, onSelectAssignment }: {
  currentDate: Date;
  employees: any[];
  rosterByEmployee: Record<string, Record<string, any>>;
  onSelectAssignment: (assignment: any) => void;
}) {
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(currentDate);
  const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: calendarStart, end: calendarEnd });
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <div className="overflow-hidden">
      <div className="grid grid-cols-7 border-b border-border">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
          <div key={day} className="p-2 text-center text-xs font-medium text-muted-foreground">{day}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const dayKey = format(day, "yyyy-MM-dd");
          const isCurrentMonth = isSameMonth(day, currentDate);
          const isToday = isSameDay(day, today);

          return (
            <div
              key={dayKey}
              className={cn(
                "relative min-h-[120px] p-1 border-r border-b border-border",
                "flex flex-col",
                !isCurrentMonth && "bg-muted/30",
                isToday && "bg-primary/10"
              )}
              style={{ minHeight: "120px" }}
            >
              <div className={cn("flex items-center justify-between mb-1", isToday && "text-primary font-semibold")}>
                <span className="text-sm">{format(day, "d")}</span>
              </div>
              <div className="flex-1 overflow-y-auto space-y-1">
                {employees.slice(0, 4).map((emp) => {
                  const assignment = rosterByEmployee[emp.id]?.[dayKey];
                  const shiftType = assignment?.shift_type || "off";
                  const shiftConfig = SHIFT_TYPE_COLORS[shiftType] || SHIFT_TYPE_COLORS.off;
                  return assignment ? (
                    <div
                      key={emp.id}
                      className={cn("text-[10px] px-1.5 py-0.5 rounded truncate cursor-pointer", shiftConfig.bg, shiftConfig.text)}
                      onClick={() => onSelectAssignment({ ...assignment, employee_id: emp.id, employee_name: emp.name, date: dayKey })}
                    >
                      {shiftConfig.icon}
                      {emp.name.split(" ")[0]}: {assignment.shift_name || shiftType}
                    </div>
                  ) : null;
                })}
                {employees.length > 4 && (
                  <div className="text-[10px] text-center text-muted-foreground">
                    +{employees.length - 4} more
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function formatDateStr(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return formatDateOnly(match[0], { day: "numeric", month: "short", year: "numeric" });
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}