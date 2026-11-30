import { useState, useCallback } from "react";
import { motion } from "framer-motion";
import {
  Filter,
  Download,
  Eye,
  Plus,
  CheckCircle2,
  X,
  AlertTriangle,
  Clock,
  UserPlus,
  RefreshCw,
  FileText,
  Mail,
  Phone,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useOnboardingEmployees } from "@/hooks/useManagerApi";
import { useTeamMembers } from "@/hooks/useManagerApi";
import { formatDateStr } from "@/features/leaves/mappers";
import { statusBadgeClass } from "@/lib/status-styles";
import { cn } from "@/lib/utils";
import { SimplePagination } from "@/components/ui/pagination";

const ONBOARDING_STATUS_CONFIG = {
  pending: { label: "Pending", class: statusBadgeClass("warning") },
  in_progress: { label: "In Progress", class: statusBadgeClass("info") },
  completed: { label: "Completed", class: statusBadgeClass("approved") },
  on_hold: { label: "On Hold", class: statusBadgeClass("critical") },
  cancelled: { label: "Cancelled", class: statusBadgeClass("default") },
};

const STEP_STATUS_CONFIG = {
  pending: { label: "Pending", class: statusBadgeClass("default") },
  in_progress: { label: "In Progress", class: statusBadgeClass("info") },
  completed: { label: "Completed", class: statusBadgeClass("approved") },
  skipped: { label: "Skipped", class: statusBadgeClass("warning") },
};

export function OnboardingPage() {
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedEmployee, setSelectedEmployee] = useState<any>(null);

  const { data: onboardingData, isLoading } = useOnboardingEmployees({ page, limit, status: statusFilter });
  const { data: teamMembers } = useTeamMembers({ limit: 500 });

  const handleUpdateStatus = async (employeeId: string, status: string) => {
    try {
      await api.post(`/manager/onboarding/${employeeId}/status`, { status });
      toast.success("Onboarding status updated");
      setSelectedEmployee(null);
    } catch (err: any) {
      toast.error(err?.message || "Failed to update status");
    }
  };

  if (isLoading && !onboardingData) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold">Team Onboarding</h1>
            <p className="text-muted-foreground">Track and manage new employee onboarding</p>
          </div>
        </div>
        <Card>
          <CardContent className="pt-0 p-6">
            <div className="space-y-3">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-12 bg-muted rounded animate-pulse" />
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
          <h1 className="font-display text-2xl font-semibold">Team Onboarding</h1>
          <p className="text-muted-foreground">Track and manage new employee onboarding</p>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search onboarding..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex items-center gap-2">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[160px]">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Status</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="in_progress">In Progress</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="on_hold">On Hold</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Joining Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Progress</TableHead>
                  <TableHead>Current Step</TableHead>
                  <TableHead className="w-40">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {onboardingData?.items && onboardingData.items.length > 0 ? (
                  onboardingData.items.map((emp) => {
                    const statusCfg = ONBOARDING_STATUS_CONFIG[emp.status as keyof typeof ONBOARDING_STATUS_CONFIG] || ONBOARDING_STATUS_CONFIG.pending;
                    const progress = emp.steps_completed ? `${emp.steps_completed}/${emp.total_steps}` : "0/0";
                    return (
                      <TableRow key={emp.id}>
                        <TableCell className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-medium">
                            {emp.name?.split(" ").map((n: string) => n[0]).join("") || "E"}
                          </div>
                          <div>
                            <div className="font-medium">{emp.name}</div>
                            <div className="text-xs text-muted-foreground">{emp.employee_id || emp.employeeId}</div>
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{emp.department}</TableCell>
                        <TableCell>{emp.joining_date ? formatDateStr(emp.joining_date) : "—"}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={statusCfg.class}>{statusCfg.label}</Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Progress value={emp.total_steps > 0 ? (emp.steps_completed / emp.total_steps) * 100 : 0} className="h-2 w-32" />
                            <span className="text-sm text-muted-foreground">{progress}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          {emp.current_step && (
                            <Badge variant="outline" className={STEP_STATUS_CONFIG[emp.current_step_status as keyof typeof STEP_STATUS_CONFIG]?.class}>
                              {emp.current_step}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setSelectedEmployee(emp)}>
                                <Eye className="mr-2 h-4 w-4" /> View Details
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              {emp.status !== "completed" && (
                                <>
                                  <DropdownMenuItem onClick={() => handleUpdateStatus(emp.id, "in_progress")}>
                                    <Clock className="mr-2 h-4 w-4" /> Start Onboarding
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => handleUpdateStatus(emp.id, "completed")}>
                                    <CheckCircle2 className="mr-2 h-4 w-4" /> Mark Complete
                                  </DropdownMenuItem>
                                </>
                              )}
                              <DropdownMenuItem onClick={() => handleUpdateStatus(emp.id, "on_hold")}>
                                <AlertTriangle className="mr-2 h-4 w-4" /> Put On Hold
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      No onboarding records found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {onboardingData && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t">
              <SimplePagination currentPage={page} totalPages={onboardingData.meta.pages} onPageChange={setPage} />
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedEmployee} onOpenChange={(open) => !open && setSelectedEmployee(null)}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Onboarding Details</DialogTitle>
            <DialogDescription>{selectedEmployee?.name} - {selectedEmployee?.employee_id}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {selectedEmployee && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4 p-4 bg-muted/50 rounded-lg">
                  <div><p className="text-sm text-muted-foreground">Employee</p><p className="font-medium">{selectedEmployee.name}</p></div>
                  <div><p className="text-sm text-muted-foreground">Employee ID</p><p>{selectedEmployee.employee_id}</p></div>
                  <div><p className="text-sm text-muted-foreground">Department</p><p>{selectedEmployee.department}</p></div>
                  <div><p className="text-sm text-muted-foreground">Designation</p><p>{selectedEmployee.designation}</p></div>
                  <div><p className="text-sm text-muted-foreground">Joining Date</p><p>{selectedEmployee.joining_date ? formatDateStr(selectedEmployee.joining_date) : "—"}</p></div>
                  <div><p className="text-sm text-muted-foreground">Status</p><p><Badge variant="outline" className={ONBOARDING_STATUS_CONFIG[selectedEmployee.status as keyof typeof ONBOARDING_STATUS_CONFIG]?.class}>{ONBOARDING_STATUS_CONFIG[selectedEmployee.status as keyof typeof ONBOARDING_STATUS_CONFIG]?.label}</Badge></p></div>
                </div>

                <div>
                  <h4 className="font-medium mb-3">Onboarding Steps</h4>
                  <div className="space-y-2">
                    {selectedEmployee.steps?.map((step: any) => (
                      <Card key={step.id} className="p-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className={cn("h-8 w-8 rounded-full flex items-center justify-center text-sm font-medium",
                              step.status === "completed" && "bg-emerald-100 text-emerald-600",
                              step.status === "in_progress" && "bg-blue-100 text-blue-600",
                              step.status === "pending" && "bg-gray-100 text-gray-600",
                              step.status === "skipped" && "bg-amber-100 text-amber-600"
                            )}>
                              {step.status === "completed" && <CheckCircle2 className="h-4 w-4" />}
                              {step.status === "in_progress" && <Clock className="h-4 w-4" />}
                              {step.status === "pending" && <span>{step.order}</span>}
                              {step.status === "skipped" && <X className="h-4 w-4" />}
                            </div>
                            <div>
                              <h5 className="font-medium">{step.name}</h5>
                              <p className="text-sm text-muted-foreground">{step.description}</p>
                            </div>
                          </div>
                          <Badge variant="outline" className={STEP_STATUS_CONFIG[step.status as keyof typeof STEP_STATUS_CONFIG]?.class}>
                            {STEP_STATUS_CONFIG[step.status as keyof typeof STEP_STATUS_CONFIG]?.label}
                          </Badge>
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>

                {selectedEmployee.documents && selectedEmployee.documents.length > 0 && (
                  <div>
                    <h4 className="font-medium mb-3">Required Documents</h4>
                    <div className="space-y-2">
                      {selectedEmployee.documents.map((doc: any) => (
                        <Card key={doc.id} className="p-4 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <FileText className="h-5 w-5 text-muted-foreground" />
                            <div>
                              <p className="font-medium">{doc.name}</p>
                              <p className="text-sm text-muted-foreground">{doc.type}</p>
                            </div>
                          </div>
                          <Badge variant="outline" className={doc.status === "submitted" ? statusBadgeClass("approved") : doc.status === "pending" ? statusBadgeClass("warning") : statusBadgeClass("critical")}>
                            {doc.status}
                          </Badge>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-4 border-t flex justify-end gap-2">
                  {selectedEmployee.status !== "completed" && (
                    <>
                      <Button variant="outline" onClick={() => handleUpdateStatus(selectedEmployee.id, "in_progress")}>
                        <Clock className="mr-2 h-4 w-4" /> Start
                      </Button>
                      <Button onClick={() => handleUpdateStatus(selectedEmployee.id, "completed")}>
                        <CheckCircle2 className="mr-2 h-4 w-4" /> Complete
                      </Button>
                    </>
                  )}
                  <Button variant="outline" onClick={() => setSelectedEmployee(null)}>Close</Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Search({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" /></svg>;
}

function MoreVertical({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="1" /><circle cx="12" cy="5" r="1" /><circle cx="12" cy="19" r="1" /></svg>;
}

function Pagination({ currentPage, totalPages, onPageChange }: { currentPage: number; totalPages: number; onPageChange: (page: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon" onClick={() => onPageChange(currentPage - 1)} disabled={currentPage <= 1}>
        <ChevronLeft className="h-4 w-4" />
      </Button>
      {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
        let pageNum = i + 1;
        if (totalPages > 5) {
          if (currentPage > 3 && currentPage < totalPages - 2) {
            pageNum = currentPage - 2 + i;
          } else if (currentPage >= totalPages - 2) {
            pageNum = totalPages - 4 + i;
          }
        }
        return (
          <Button
            key={pageNum}
            variant={currentPage === pageNum ? "default" : "outline"}
            size="icon"
            onClick={() => onPageChange(pageNum)}
            className="h-8 w-8"
          >
            {pageNum}
          </Button>
        );
      })}
      <Button variant="outline" size="icon" onClick={() => onPageChange(currentPage + 1)} disabled={currentPage >= totalPages}>
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
}

function ChevronLeft({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>;
}

function ChevronRight({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>;
}