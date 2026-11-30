import { useState, useCallback, useMemo } from "react";
import { motion } from "framer-motion";
import {
  Download,
  Filter,
  Calendar,
  BarChart2,
  FileText,
  Users,
  Clock,
  DollarSign,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  X,
  RefreshCw,
  Eye,
  MoreVertical,
  Plus,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTeamMembers } from "@/hooks/useManagerApi";
import { formatDateStr } from "@/features/leaves/mappers";
import { statusBadgeClass } from "@/lib/status-styles";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

const REPORT_TYPES = [
  { id: "attendance", label: "Team Attendance", description: "Daily, weekly, monthly attendance records with filters", icon: Users },
  { id: "absenteeism", label: "Absenteeism", description: "Absence patterns, frequency, and trends", icon: AlertTriangle },
  { id: "late-arrivals", label: "Late Arrivals", description: "Late arrival analysis by employee, department, date", icon: Clock },
  { id: "leave-utilization", label: "Leave Utilization", description: "Leave balance usage, types, and trends", icon: FileText },
  { id: "productivity", label: "Team Productivity", description: "Performance metrics, goal completion, KPIs", icon: TrendingUp },
  { id: "overtime", label: "Overtime", description: "Overtime hours, costs, and patterns", icon: DollarSign },
  { id: "timesheets", label: "Timesheets", description: "Submitted, approved, pending timesheets", icon: Clock },
  { id: "performance", label: "Employee Performance", description: "Individual and team performance scores", icon: BarChart2 },
  { id: "approval-turnaround", label: "Approval Turnaround", description: "Time to approve/reject requests by type", icon: CheckCircle2 },
] as const;

type ReportType = typeof REPORT_TYPES[number]["id"];

export function ReportsPage() {
  const [selectedReport, setSelectedReport] = useState<ReportType | null>("attendance");
  const [dateRange, setDateRange] = useState<{ from: Date | undefined; to: Date | undefined }>({
    from: new Date(new Date().setDate(new Date().getDate() - 30)),
    to: new Date(),
  });
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [formatFilter, setFormatFilter] = useState<"json" | "csv" | "pdf">("csv");
  const [generatedReport, setGeneratedReport] = useState<any>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [reportHistory, setReportHistory] = useState<any[]>([]);

  const { data: teamMembers } = useTeamMembers({ limit: 500 });
  const employees = teamMembers?.items || [];
  const departments = useMemo(() => {
    const depts = new Set<string>();
    employees.forEach((emp) => depts.add(emp.department));
    return Array.from(depts).sort();
  }, [employees]);

  const reportConfig = REPORT_TYPES.find((r) => r.id === selectedReport);

  const generateReport = useCallback(async () => {
    if (!selectedReport) return;
    setIsGenerating(true);
    try {
      const res = await api.post("/manager/reports/generate", {
        reportType: selectedReport,
        startDate: dateRange.from?.toISOString().split("T")[0],
        endDate: dateRange.to?.toISOString().split("T")[0],
        employeeIds: employeeFilter ? [employeeFilter] : undefined,
        departmentIds: departmentFilter ? [departmentFilter] : undefined,
        format: formatFilter,
      });
      const report = res.data?.data || res.data;
      setGeneratedReport(report);
      if (report.downloadUrl) {
        const a = document.createElement("a");
        a.href = report.downloadUrl;
        a.download = `report-${selectedReport}-${new Date().toISOString().split("T")[0]}.${formatFilter}`;
        a.click();
      }
      toast.success("Report generated successfully");
      setReportHistory((prev) => [
        { id: Date.now(), type: selectedReport, date: new Date().toISOString(), format: formatFilter, status: "completed" },
        ...prev.slice(0, 9),
      ]);
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate report");
    } finally {
      setIsGenerating(false);
    }
  }, [selectedReport, dateRange, employeeFilter, departmentFilter, formatFilter]);

  const handleExport = useCallback(async () => {
    if (!generatedReport?.downloadUrl) return;
    const a = document.createElement("a");
    a.href = generatedReport.downloadUrl;
    a.download = `report-${selectedReport}-${new Date().toISOString().split("T")[0]}.${formatFilter}`;
    a.click();
  }, [generatedReport, selectedReport, formatFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Reports & Analytics</h1>
          <p className="text-muted-foreground">Generate and download team reports</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Report Types</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="space-y-2">
              {REPORT_TYPES.map((report) => (
                <Button
                  key={report.id}
                  variant={selectedReport === report.id ? "default" : "outline"}
                  className="w-full justify-start gap-3 text-left"
                  onClick={() => { setSelectedReport(report.id); setGeneratedReport(null); }}
                >
                  <report.icon className="h-5 w-5 shrink-0" />
                  <div className="flex-1 text-left">
                    <p className="font-medium">{report.label}</p>
                    <p className="text-xs text-muted-foreground">{report.description}</p>
                  </div>
                  {selectedReport === report.id && <CheckCircle2 className="h-4 w-4" />}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{reportConfig?.label || "Select a Report"}</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {reportConfig ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="text-sm font-medium text-muted-foreground">Date Range</label>
                    <div className="flex items-center gap-2 mt-1">
                      <Input
                        type="date"
                        value={dateRange.from?.toISOString().split("T")[0] || ""}
                        onChange={(e) => setDateRange((prev) => ({ ...prev, from: e.target.value ? new Date(e.target.value) : undefined }))}
                        className="w-full"
                      />
                      <span className="text-muted-foreground">to</span>
                      <Input
                        type="date"
                        value={dateRange.to?.toISOString().split("T")[0] || ""}
                        onChange={(e) => setDateRange((prev) => ({ ...prev, to: e.target.value ? new Date(e.target.value) : undefined }))}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-muted-foreground">Employee</label>
                    <Select value={employeeFilter} onValueChange={setEmployeeFilter}>
                      <SelectTrigger className="mt-1 w-full">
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
                  </div>
                  <div>
                    <label className="text-sm font-medium text-muted-foreground">Department</label>
                    <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
                      <SelectTrigger className="mt-1 w-full">
                        <SelectValue placeholder="All Departments" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="">All Departments</SelectItem>
                        {departments.map((dept) => (
                          <SelectItem key={dept} value={dept}>{dept}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-muted-foreground">Format</label>
                    <Select value={formatFilter} onValueChange={setFormatFilter}>
                      <SelectTrigger className="mt-1 w-full">
                        <SelectValue placeholder="Select format" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="csv">CSV</SelectItem>
                        <SelectItem value="pdf">PDF</SelectItem>
                        <SelectItem value="json">JSON</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-4 border-t">
                  <Button variant="outline" onClick={generateReport} disabled={isGenerating} className="gap-2">
                    {isGenerating ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        Generating...
                      </>
                    ) : (
                      <>
                        <FileText className="h-4 w-4" />
                        Generate Report
                      </>
                    )}
                  </Button>
                  {generatedReport?.downloadUrl && (
                    <Button variant="outline" onClick={handleExport} className="gap-2">
                      <Download className="h-4 w-4" />
                      Download
                    </Button>
                  )}
                </div>

                {generatedReport && (
                  <div className="p-4 bg-muted/50 rounded-lg border border-border">
                    <h4 className="font-medium mb-2">Report Preview</h4>
                    <div className="max-h-96 overflow-auto font-mono text-sm">
                      <pre>{JSON.stringify(generatedReport.data || generatedReport, null, 2)}</pre>
                    </div>
                  </div>
                )}

                {reportHistory.length > 0 && (
                  <div>
                    <h4 className="font-medium mb-3">Recent Reports</h4>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Report Type</TableHead>
                            <TableHead>Generated</TableHead>
                            <TableHead>Format</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="w-40">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {reportHistory.map((report) => (
                            <TableRow key={report.id}>
                              <TableCell>{REPORT_TYPES.find(r => r.id === report.type)?.label || report.type}</TableCell>
                              <TableCell>{formatDateStr(report.date)}</TableCell>
                              <TableCell>{report.format.toUpperCase()}</TableCell>
                              <TableCell>
                                <Badge variant="outline" className={report.status === "completed" ? statusBadgeClass("approved") : statusBadgeClass("warning")}>
                                  {report.status}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-8 w-8">
                                      <MoreVertical className="h-4 w-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end">
                                    <DropdownMenuItem>
                                      <Download className="mr-2 h-4 w-4" /> Download
                                    </DropdownMenuItem>
                                    <DropdownMenuItem>
                                      <Eye className="mr-2 h-4 w-4" /> View
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem className="text-destructive">
                                      <X className="mr-2 h-4 w-4" /> Delete
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-12 text-center text-muted-foreground">
                <BarChart2 className="mx-auto mb-3 h-12 w-12 text-muted-foreground" />
                <p>Select a report type from the left to configure and generate</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Scheduled Reports</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="p-8 text-center text-muted-foreground">
            <Calendar className="mx-auto mb-3 h-12 w-12 text-muted-foreground" />
            <p>No scheduled reports configured</p>
            <Button variant="outline" className="mt-4 gap-2">
              <Plus className="h-4 w-4" />
              Create Schedule
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}