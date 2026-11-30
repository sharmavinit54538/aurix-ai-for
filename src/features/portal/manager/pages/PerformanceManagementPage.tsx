import { useState, useCallback, useMemo } from "react";
import { motion } from "framer-motion";
import {
  Target,
  TrendingUp,
  TrendingDown,
  Star,
  AlertTriangle,
  Users,
  BookOpen,
  MessageSquare,
  Calendar,
  Filter,
  Download,
  Eye,
  Plus,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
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
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { useTeamPerformance, useEmployeePerformance } from "@/hooks/useManagerApi";
import { useTeamMembers } from "@/hooks/useManagerApi";
import { formatDateStr } from "@/features/leaves/mappers";
import { statusBadgeClass } from "@/lib/status-styles";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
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
  PieChart,
  Pie,
  Cell,
} from "recharts";

const PRIORITY_COLORS = {
  high: { label: "High", class: statusBadgeClass("critical") },
  medium: { label: "Medium", class: statusBadgeClass("warning") },
  low: { label: "Low", class: statusBadgeClass("info") },
};

const REVIEW_STATUS_CONFIG = {
  completed: { label: "Completed", class: statusBadgeClass("approved") },
  in_progress: { label: "In Progress", class: statusBadgeClass("info") },
  pending: { label: "Pending", class: statusBadgeClass("warning") },
  overdue: { label: "Overdue", class: statusBadgeClass("critical") },
};

export function PerformanceManagementPage() {
  const [activeTab, setActiveTab] = useState<"overview" | "goals" | "reviews" | "feedback" | "training">("overview");
  const [searchQuery, setSearchQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [periodFilter, setPeriodFilter] = useState("");
  const [selectedEmployee, setSelectedEmployee] = useState<string | null>(null);
  const [detailView, setDetailView] = useState<"goals" | "kpis" | "reviews" | "feedback" | "meetings" | "training" | null>(null);

  const { data: teamMembers } = useTeamMembers({ limit: 500 });
  const employees = teamMembers?.items || [];

  const filters = useMemo(() => ({
    departmentId: departmentFilter,
    period: periodFilter,
  }), [departmentFilter, periodFilter]);

  const { data: performanceData, isLoading } = useTeamPerformance(filters);
  const { data: employeePerformance } = useEmployeePerformance(selectedEmployee || "");

  const departments = useMemo(() => {
    const depts = new Set<string>();
    employees.forEach((emp) => depts.add(emp.department));
    return Array.from(depts).sort();
  }, [employees]);

  const handleExport = useCallback(async () => {
    try {
      const res = await api.get("/manager/performance/export", {
        params: filters,
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `performance-${new Date().toISOString().split("T")[0]}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success("Performance data exported successfully");
    } catch (err: any) {
      toast.error(err?.message || "Failed to export data");
    }
  }, [filters]);

  if (isLoading && !performanceData) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold">Team Performance</h1>
            <p className="text-muted-foreground">Goals, reviews, feedback, and development tracking</p>
          </div>
        </div>
        <Card>
          <CardContent className="pt-0 p-6">
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="h-24 bg-muted rounded-xl border border-border animate-pulse" />
                ))}
              </div>
              <div className="h-64 bg-muted rounded-xl border border-border animate-pulse" />
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const teamPerformance = performanceData || [];
  const avgScore = teamPerformance.length > 0
    ? teamPerformance.reduce((sum, p) => sum + (p.performanceScore || 0), 0) / teamPerformance.length
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Team Performance</h1>
          <p className="text-muted-foreground">Goals, reviews, feedback, and development tracking</p>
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
            <TabsList className="grid w-full grid-cols-5">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="goals">Goals & OKRs</TabsTrigger>
              <TabsTrigger value="reviews">Reviews</TabsTrigger>
              <TabsTrigger value="feedback">Feedback</TabsTrigger>
              <TabsTrigger value="training">Training</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent className="pt-0">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsContent value="overview" className="mt-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                <Card className="p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-muted-foreground">Team Avg Score</p>
                      <p className="font-display text-3xl font-semibold">{avgScore.toFixed(1)}</p>
                    </div>
                    <Target className="h-8 w-8 text-primary" />
                  </div>
                </Card>
                <Card className="p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-muted-foreground">Active Goals</p>
                      <p className="font-display text-3xl font-semibold">
                        {teamPerformance.reduce((sum, p) => sum + (p.goals?.filter((g: any) => g.progress < 100).length || 0), 0)}
                      </p>
                    </div>
                    <TrendingUp className="h-8 w-8 text-green-600" />
                  </div>
                </Card>
                <Card className="p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-muted-foreground">Pending Reviews</p>
                      <p className="font-display text-3xl font-semibold">
                        {teamPerformance.reduce((sum, p) => sum + (p.reviews?.filter((r: any) => r.status === "pending").length || 0), 0)}
                      </p>
                    </div>
                    <AlertTriangle className="h-8 w-8 text-amber-600" />
                  </div>
                </Card>
                <Card className="p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-muted-foreground">Training Due</p>
                      <p className="font-display text-3xl font-semibold">
                        {teamPerformance.reduce((sum, p) => sum + (p.training?.filter((t: any) => t.status !== "completed").length || 0), 0)}
                      </p>
                    </div>
                    <BookOpen className="h-8 w-8 text-blue-600" />
                  </div>
                </Card>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Performance Distribution</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={[
                              { name: "Excellent (90-100)", value: teamPerformance.filter(p => (p.performanceScore || 0) >= 90).length, fill: "var(--chart-1)" },
                              { name: "Good (75-89)", value: teamPerformance.filter(p => (p.performanceScore || 0) >= 75 && (p.performanceScore || 0) < 90).length, fill: "var(--chart-2)" },
                              { name: "Average (60-74)", value: teamPerformance.filter(p => (p.performanceScore || 0) >= 60 && (p.performanceScore || 0) < 75).length, fill: "var(--chart-3)" },
                              { name: "Needs Improvement (<60)", value: teamPerformance.filter(p => (p.performanceScore || 0) < 60).length, fill: "var(--chart-4)" },
                            ]}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={100}
                            dataKey="value"
                            paddingAngle={4}
                            label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                          >
                            {[
                              { name: "Excellent (90-100)", value: teamPerformance.filter(p => (p.performanceScore || 0) >= 90).length, fill: "var(--chart-1)" },
                              { name: "Good (75-89)", value: teamPerformance.filter(p => (p.performanceScore || 0) >= 75 && (p.performanceScore || 0) < 90).length, fill: "var(--chart-2)" },
                              { name: "Average (60-74)", value: teamPerformance.filter(p => (p.performanceScore || 0) >= 60 && (p.performanceScore || 0) < 75).length, fill: "var(--chart-3)" },
                              { name: "Needs Improvement (<60)", value: teamPerformance.filter(p => (p.performanceScore || 0) < 60).length, fill: "var(--chart-4)" },
                            ].map((entry, index) => (
                              <Cell key={index} fill={entry.fill} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                          <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Department-wise Average</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={getDepartmentPerformance(teamPerformance)} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                          <CartesianGrid stroke="oklch(0.5 0.02 264 / 0.1)" vertical={false} />
                          <XAxis dataKey="department" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                          <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} domain={[0, 100]} />
                          <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                          <Bar dataKey="avgScore" name="Avg Score" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              </div>

              <div className="mt-6">
                <h3 className="font-semibold mb-3">Team Members Performance</h3>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Employee</TableHead>
                        <TableHead>Department</TableHead>
                        <TableHead>Designation</TableHead>
                        <TableHead>Performance Score</TableHead>
                        <TableHead>Active Goals</TableHead>
                        <TableHead>Pending Reviews</TableHead>
                        <TableHead>Training Due</TableHead>
                        <TableHead className="w-40">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {teamPerformance.map((emp) => (
                        <TableRow key={emp.employeeId}>
                          <TableCell className="font-medium">{emp.employeeName}</TableCell>
                          <TableCell className="text-muted-foreground">{emp.department}</TableCell>
                          <TableCell className="text-muted-foreground">{emp.designation}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <span className={cn("font-semibold", getScoreColor(emp.performanceScore))}>{emp.performanceScore || "—"}</span>
                              <Progress value={emp.performanceScore || 0} className="h-2 w-24" />
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{emp.goals?.filter((g: any) => g.progress < 100).length || 0} active</Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={emp.reviews?.some((r: any) => r.status === "pending") ? "bg-amber-100 text-amber-800" : ""}>
                              {emp.reviews?.filter((r: any) => r.status === "pending").length || 0} pending
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{emp.training?.filter((t: any) => t.status !== "completed").length || 0} due</Badge>
                          </TableCell>
                          <TableCell>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8">
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => { setSelectedEmployee(emp.employeeId); setDetailView("goals"); }}>
                                  <Target className="mr-2 h-4 w-4" /> View Goals
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => { setSelectedEmployee(emp.employeeId); setDetailView("kpis"); }}>
                                  <TrendingUp className="mr-2 h-4 w-4" /> View KPIs
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => { setSelectedEmployee(emp.employeeId); setDetailView("reviews"); }}>
                                  <Star className="mr-2 h-4 w-4" /> View Reviews
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => { setSelectedEmployee(emp.employeeId); setDetailView("feedback"); }}>
                                  <MessageSquare className="mr-2 h-4 w-4" /> View Feedback
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => { setSelectedEmployee(emp.employeeId); setDetailView("meetings"); }}>
                                  <Calendar className="mr-2 h-4 w-4" /> 1-on-1 Meetings
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => { setSelectedEmployee(emp.employeeId); setDetailView("training"); }}>
                                  <BookOpen className="mr-2 h-4 w-4" /> Training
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
            </TabsContent>

            <TabsContent value="goals" className="mt-4">
              <div className="space-y-4">
                {teamPerformance.flatMap((emp) =>
                  emp.goals?.map((goal: any) => ({
                    ...goal,
                    employeeName: emp.employeeName,
                    employeeId: emp.employeeId,
                    department: emp.department,
                  })) || []
                ).map((goal) => (
                  <Card key={goal.id} className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-medium">{goal.goal}</h4>
                          <Badge variant="outline" className={PRIORITY_COLORS[goal.priority as keyof typeof PRIORITY_COLORS]?.class}>
                            {PRIORITY_COLORS[goal.priority as keyof typeof PRIORITY_COLORS]?.label}
                          </Badge>
                          <Badge variant="outline">{goal.progress}%</Badge>
                        </div>
                        <div className="mt-2 flex items-center gap-4 text-sm text-muted-foreground">
                          <span>{goal.employeeName}</span>
                          <span>{goal.department}</span>
                          <span>Due: {formatDateStr(goal.dueDate)}</span>
                        </div>
                        <Progress value={goal.progress} className="mt-3 h-2" />
                      </div>
                      <Button variant="outline" size="sm" onClick={() => { setSelectedEmployee(goal.employeeId); setDetailView("goals"); }}>
                        <Eye className="mr-1 h-3.5 w-3.5" /> Details
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="reviews" className="mt-4">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Review Period</TableHead>
                      <TableHead>Rating</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Reviewer</TableHead>
                      <TableHead className="w-40">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {teamPerformance.flatMap((emp) =>
                      emp.reviews?.map((review: any) => ({
                        ...review,
                        employeeName: emp.employeeName,
                        employeeId: emp.employeeId,
                        department: emp.department,
                      })) || []
                    ).map((review) => (
                      <TableRow key={review.id}>
                        <TableCell className="font-medium">{review.employeeName}</TableCell>
                        <TableCell className="text-muted-foreground">{review.department}</TableCell>
                        <TableCell>{review.period}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold">{review.rating || "—"}</span>
                            <Progress value={(review.rating || 0) * 20} className="h-2 w-20" />
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={REVIEW_STATUS_CONFIG[review.status as keyof typeof REVIEW_STATUS_CONFIG]?.class}>
                            {REVIEW_STATUS_CONFIG[review.status as keyof typeof REVIEW_STATUS_CONFIG]?.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{review.reviewer || "—"}</TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => { setSelectedEmployee(review.employeeId); setDetailView("reviews"); }}>
                                <Eye className="mr-2 h-4 w-4" /> View Review
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>

            <TabsContent value="feedback" className="mt-4">
              <div className="space-y-4">
                {teamPerformance.flatMap((emp) =>
                  emp.feedback?.map((fb: any) => ({
                    ...fb,
                    employeeName: emp.employeeName,
                    employeeId: emp.employeeId,
                    department: emp.department,
                  })) || []
                ).map((fb) => (
                  <Card key={fb.id} className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <h4 className="font-medium">{fb.type}</h4>
                          <Badge variant="outline">{fb.from}</Badge>
                        </div>
                        <p className="mt-2 text-sm text-muted-foreground">{fb.content}</p>
                        <div className="mt-2 text-xs text-muted-foreground">
                          {fb.employeeName} · {fb.department} · {formatDateStr(fb.date)}
                        </div>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="training" className="mt-4">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Training</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead>Progress</TableHead>
                      <TableHead className="w-40">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {teamPerformance.flatMap((emp) =>
                      emp.training?.map((training: any) => ({
                        ...training,
                        employeeName: emp.employeeName,
                        employeeId: emp.employeeId,
                        department: emp.department,
                      })) || []
                    ).map((training) => (
                      <TableRow key={training.id}>
                        <TableCell className="font-medium">{training.employeeName}</TableCell>
                        <TableCell className="text-muted-foreground">{training.department}</TableCell>
                        <TableCell>{training.name}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={training.status === "completed" ? statusBadgeClass("approved") : training.status === "in_progress" ? statusBadgeClass("info") : statusBadgeClass("warning")}>
                            {training.status}
                          </Badge>
                        </TableCell>
                        <TableCell>{formatDateStr(training.dueDate)}</TableCell>
                        <TableCell>
                          <Progress value={training.progress || 0} className="h-2 w-32" />
                        </TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => { setSelectedEmployee(training.employeeId); setDetailView("training"); }}>
                                <Eye className="mr-2 h-4 w-4" /> View Details
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <Dialog open={!!selectedEmployee && !!detailView} onOpenChange={(open) => !open && (setSelectedEmployee(null), setDetailView(null))}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Employee Performance Details</DialogTitle>
            <DialogDescription>{detailView?.charAt(0).toUpperCase() + detailView?.slice(1)} for {employeePerformance?.employeeName}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {selectedEmployee && detailView && employeePerformance && (
              <div className="space-y-6">
                {detailView === "goals" && (
                  <div>
                    <h4 className="font-medium mb-3">Goals & OKRs</h4>
                    <div className="space-y-3">
                      {employeePerformance.goals.map((goal: any) => (
                        <Card key={goal.id} className="p-4">
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h5 className="font-medium">{goal.goal}</h5>
                                <Badge variant="outline" className={PRIORITY_COLORS[goal.priority as keyof typeof PRIORITY_COLORS]?.class}>
                                  {PRIORITY_COLORS[goal.priority as keyof typeof PRIORITY_COLORS]?.label}
                                </Badge>
                                <Badge variant="outline">{goal.progress}%</Badge>
                              </div>
                              <p className="mt-1 text-sm text-muted-foreground">Due: {formatDateStr(goal.dueDate)}</p>
                              <Progress value={goal.progress} className="mt-2 h-2" />
                            </div>
                          </div>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}
                {detailView === "kpis" && (
                  <div>
                    <h4 className="font-medium mb-3">KPIs</h4>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>KPI</TableHead>
                            <TableHead>Target</TableHead>
                            <TableHead>Actual</TableHead>
                            <TableHead>Unit</TableHead>
                            <TableHead>Achievement</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {employeePerformance.kpis.map((kpi: any) => (
                            <TableRow key={kpi.id}>
                              <TableCell className="font-medium">{kpi.name}</TableCell>
                              <TableCell>{kpi.target}</TableCell>
                              <TableCell>{kpi.actual}</TableCell>
                              <TableCell>{kpi.unit}</TableCell>
                              <TableCell>
                                <Progress value={kpi.target > 0 ? (kpi.actual / kpi.target) * 100 : 0} className="h-2 w-32" />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}
                {detailView === "reviews" && (
                  <div>
                    <h4 className="font-medium mb-3">Performance Reviews</h4>
                    <div className="space-y-3">
                      {employeePerformance.reviews.map((review: any) => (
                        <Card key={review.id} className="p-4">
                          <div className="flex items-center justify-between">
                            <div>
                              <h5 className="font-medium">{review.period}</h5>
                              <p className="text-sm text-muted-foreground">Reviewer: {review.reviewer}</p>
                            </div>
                            <div className="text-right">
                              <p className="font-display text-2xl font-semibold">{review.rating || "—"}</p>
                              <Badge variant="outline" className={REVIEW_STATUS_CONFIG[review.status as keyof typeof REVIEW_STATUS_CONFIG]?.class}>
                                {REVIEW_STATUS_CONFIG[review.status as keyof typeof REVIEW_STATUS_CONFIG]?.label}
                              </Badge>
                            </div>
                          </div>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}
                {detailView === "feedback" && (
                  <div>
                    <h4 className="font-medium mb-3">Feedback Received</h4>
                    <div className="space-y-3">
                      {employeePerformance.feedback.map((fb: any) => (
                        <Card key={fb.id} className="p-4">
                          <div className="flex items-center gap-2 mb-2">
                            <Badge variant="outline">{fb.type}</Badge>
                            <Badge variant="outline">{fb.from}</Badge>
                            <span className="text-sm text-muted-foreground ml-auto">{formatDateStr(fb.date)}</span>
                          </div>
                          <p className="text-sm text-muted-foreground">{fb.content}</p>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}
                {detailView === "meetings" && (
                  <div>
                    <h4 className="font-medium mb-3">1-on-1 Meetings</h4>
                    <div className="space-y-3">
                      {employeePerformance.meetings.map((meeting: any) => (
                        <Card key={meeting.id} className="p-4">
                          <div className="flex items-center justify-between">
                            <div>
                              <h5 className="font-medium">{meeting.type}</h5>
                              <p className="text-sm text-muted-foreground">{formatDateStr(meeting.date)}</p>
                            </div>
                            <Button variant="outline" size="sm" onClick={() => { setSelectedEmployee(employeePerformance.employeeId); setDetailView("meetings"); }}>
                              <Eye className="mr-1 h-3.5 w-3.5" /> View Notes
                            </Button>
                          </div>
                          {meeting.notes && <p className="mt-2 text-sm text-muted-foreground">{meeting.notes}</p>}
                        </Card>
                      ))}
                    </div>
                  </div>
                )}
                {detailView === "training" && (
                  <div>
                    <h4 className="font-medium mb-3">Training & Development</h4>
                    <div className="space-y-3">
                      {employeePerformance.training.map((training: any) => (
                        <Card key={training.id} className="p-4">
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2">
                                <h5 className="font-medium">{training.name}</h5>
                                <Badge variant="outline" className={training.status === "completed" ? statusBadgeClass("approved") : training.status === "in_progress" ? statusBadgeClass("info") : statusBadgeClass("warning")}>
                                  {training.status}
                                </Badge>
                              </div>
                              <p className="mt-1 text-sm text-muted-foreground">Due: {formatDateStr(training.dueDate)}</p>
                              <Progress value={training.progress || 0} className="mt-2 h-2" />
                            </div>
                          </div>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function getScoreColor(score: number | undefined) {
  if (!score) return "text-muted-foreground";
  if (score >= 90) return "text-emerald-600";
  if (score >= 75) return "text-green-600";
  if (score >= 60) return "text-amber-600";
  return "text-destructive";
}

function getDepartmentPerformance(data: any[]) {
  const depts: Record<string, { department: string; scores: number[] }> = {};
  data.forEach((emp) => {
    if (!depts[emp.department]) {
      depts[emp.department] = { department: emp.department, scores: [] };
    }
    if (emp.performanceScore) {
      depts[emp.department].scores.push(emp.performanceScore);
    }
  });
  return Object.values(depts).map((d) => ({
    department: d.department,
    avgScore: d.scores.length > 0 ? d.scores.reduce((a, b) => a + b, 0) / d.scores.length : 0,
  }));
}