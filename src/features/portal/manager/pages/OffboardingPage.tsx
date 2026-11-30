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
  UserMinus,
  RefreshCw,
  FileText,
  Mail,
  Phone,
  Package,
  Key,
  Calendar,
  DollarSign,
  UserCheck,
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useOffboardingEmployees } from "@/hooks/useManagerApi";
import { useTeamMembers } from "@/hooks/useManagerApi";
import { formatDateStr } from "@/features/leaves/mappers";
import { statusBadgeClass } from "@/lib/status-styles";
import { cn } from "@/lib/utils";
import { SimplePagination } from "@/components/ui/pagination";

const OFFBOARDING_STATUS_CONFIG = {
  notice_submitted: { label: "Notice Submitted", class: statusBadgeClass("warning") },
  exit_interview_scheduled: { label: "Exit Interview Scheduled", class: statusBadgeClass("info") },
  exit_interview_completed: { label: "Exit Interview Completed", class: statusBadgeClass("approved") },
  clearance_in_progress: { label: "Clearance In Progress", class: statusBadgeClass("warning") },
  clearance_completed: { label: "Clearance Completed", class: statusBadgeClass("approved") },
  final_settlement_pending: { label: "Final Settlement Pending", class: statusBadgeClass("warning") },
  final_settlement_completed: { label: "Final Settlement Completed", class: statusBadgeClass("approved") },
  relieved: { label: "Relieved", class: statusBadgeClass("approved") },
  cancelled: { label: "Cancelled", class: statusBadgeClass("default") },
};

const CLEARANCE_STATUS_CONFIG = {
  pending: { label: "Pending", class: statusBadgeClass("warning") },
  in_progress: { label: "In Progress", class: statusBadgeClass("info") },
  completed: { label: "Completed", class: statusBadgeClass("approved") },
  not_applicable: { label: "N/A", class: statusBadgeClass("default") },
};

export function OffboardingPage() {
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedEmployee, setSelectedEmployee] = useState<any>(null);

  const { data: offboardingData, isLoading } = useOffboardingEmployees({ page, limit, status: statusFilter });
  const { data: teamMembers } = useTeamMembers({ limit: 500 });

  const handleUpdateStatus = async (employeeId: string, status: string) => {
    try {
      await api.post(`/manager/offboarding/${employeeId}/status`, { status });
      toast.success("Offboarding status updated");
      setSelectedEmployee(null);
    } catch (err: any) {
      toast.error(err?.message || "Failed to update status");
    }
  };

  if (isLoading && !offboardingData) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold">Team Offboarding</h1>
            <p className="text-muted-foreground">Manage employee exits and clearances</p>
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
          <h1 className="font-display text-2xl font-semibold">Team Offboarding</h1>
          <p className="text-muted-foreground">Manage employee exits and clearances</p>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search offboarding..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex items-center gap-2">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[220px]">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Status</SelectItem>
                  <SelectItem value="notice_submitted">Notice Submitted</SelectItem>
                  <SelectItem value="exit_interview_scheduled">Exit Interview Scheduled</SelectItem>
                  <SelectItem value="exit_interview_completed">Exit Interview Completed</SelectItem>
                  <SelectItem value="clearance_in_progress">Clearance In Progress</SelectItem>
                  <SelectItem value="clearance_completed">Clearance Completed</SelectItem>
                  <SelectItem value="final_settlement_pending">Final Settlement Pending</SelectItem>
                  <SelectItem value="final_settlement_completed">Final Settlement Completed</SelectItem>
                  <SelectItem value="relieved">Relieved</SelectItem>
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
                  <TableHead>Last Working Day</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Exit Interview</TableHead>
                  <TableHead>Clearance</TableHead>
                  <TableHead>Final Settlement</TableHead>
                  <TableHead className="w-40">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {offboardingData?.items && offboardingData.items.length > 0 ? (
                  offboardingData.items.map((emp) => {
                    const statusCfg = OFFBOARDING_STATUS_CONFIG[emp.status as keyof typeof OFFBOARDING_STATUS_CONFIG] || OFFBOARDING_STATUS_CONFIG.notice_submitted;
                    const exitInterviewCfg = CLEARANCE_STATUS_CONFIG[emp.exit_interview_status as keyof typeof CLEARANCE_STATUS_CONFIG] || CLEARANCE_STATUS_CONFIG.pending;
                    const clearanceCfg = CLEARANCE_STATUS_CONFIG[emp.clearance_status as keyof typeof CLEARANCE_STATUS_CONFIG] || CLEARANCE_STATUS_CONFIG.pending;
                    const settlementCfg = CLEARANCE_STATUS_CONFIG[emp.settlement_status as keyof typeof CLEARANCE_STATUS_CONFIG] || CLEARANCE_STATUS_CONFIG.pending;
                    return (
                      <TableRow key={emp.id}>
                        <TableCell className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-full bg-destructive/10 flex items-center justify-center text-destructive font-medium">
                            {emp.name?.split(" ").map((n: string) => n[0]).join("") || "E"}
                          </div>
                          <div>
                            <div className="font-medium">{emp.name}</div>
                            <div className="text-xs text-muted-foreground">{emp.employee_id || emp.employeeId}</div>
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{emp.department}</TableCell>
                        <TableCell>{emp.last_working_day ? formatDateStr(emp.last_working_day) : "—"}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={statusCfg.class}>{statusCfg.label}</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={exitInterviewCfg.class}>{exitInterviewCfg.label}</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={clearanceCfg.class}>{clearanceCfg.label}</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={settlementCfg.class}>{settlementCfg.label}</Badge>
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
                              {emp.status !== "relieved" && emp.status !== "cancelled" && (
                                <>
                                  <DropdownMenuItem onClick={() => handleUpdateStatus(emp.id, "exit_interview_scheduled")}>
                                    <Calendar className="mr-2 h-4 w-4" /> Schedule Exit Interview
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => handleUpdateStatus(emp.id, "clearance_in_progress")}>
                                    <CheckCircle2 className="mr-2 h-4 w-4" /> Start Clearance
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => handleUpdateStatus(emp.id, "final_settlement_pending")}>
                                    <DollarSign className="mr-2 h-4 w-4" /> Initiate Settlement
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => handleUpdateStatus(emp.id, "relieved")}>
                                    <UserCheck className="mr-2 h-4 w-4" /> Mark Relieved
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
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                      No offboarding records found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {offboardingData && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t">
              <SimplePagination currentPage={page} totalPages={offboardingData.meta.pages} onPageChange={setPage} />
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedEmployee} onOpenChange={(open) => !open && setSelectedEmployee(null)}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Offboarding Details</DialogTitle>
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
                  <div><p className="text-sm text-muted-foreground">Notice Date</p><p>{selectedEmployee.notice_date ? formatDateStr(selectedEmployee.notice_date) : "—"}</p></div>
                  <div><p className="text-sm text-muted-foreground">Last Working Day</p><p>{selectedEmployee.last_working_day ? formatDateStr(selectedEmployee.last_working_day) : "—"}</p></div>
                  <div><p className="text-sm text-muted-foreground">Status</p><p><Badge variant="outline" className={OFFBOARDING_STATUS_CONFIG[selectedEmployee.status as keyof typeof OFFBOARDING_STATUS_CONFIG]?.class}>{OFFBOARDING_STATUS_CONFIG[selectedEmployee.status as keyof typeof OFFBOARDING_STATUS_CONFIG]?.label}</Badge></p></div>
                  <div><p className="text-sm text-muted-foreground">Resignation Type</p><p>{selectedEmployee.resignation_type || "—"}</p></div>
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <Card className="p-4">
                    <h4 className="font-medium mb-3">Exit Interview</h4>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span>Status</span>
                        <Badge variant="outline" className={CLEARANCE_STATUS_CONFIG[selectedEmployee.exit_interview_status as keyof typeof CLEARANCE_STATUS_CONFIG]?.class}>
                          {CLEARANCE_STATUS_CONFIG[selectedEmployee.exit_interview_status as keyof typeof CLEARANCE_STATUS_CONFIG]?.label}
                        </Badge>
                      </div>
                      {selectedEmployee.exit_interview_date && (
                        <div className="flex items-center justify-between">
                          <span>Scheduled</span>
                          <span>{formatDateStr(selectedEmployee.exit_interview_date)}</span>
                        </div>
                      )}
                      {selectedEmployee.exit_interview_notes && (
                        <div className="flex items-center justify-between">
                          <span>Notes</span>
                          <Button variant="ghost" size="sm" onClick={() => alert(selectedEmployee.exit_interview_notes)}>
                            <Eye className="h-3.5 w-3.5" /> View
                          </Button>
                        </div>
                      )}
                    </div>
                  </Card>

                  <Card className="p-4">
                    <h4 className="font-medium mb-3">Clearance</h4>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span>Overall Status</span>
                        <Badge variant="outline" className={CLEARANCE_STATUS_CONFIG[selectedEmployee.clearance_status as keyof typeof CLEARANCE_STATUS_CONFIG]?.class}>
                          {CLEARANCE_STATUS_CONFIG[selectedEmployee.clearance_status as keyof typeof CLEARANCE_STATUS_CONFIG]?.label}
                        </Badge>
                      </div>
                      {selectedEmployee.clearance_items && selectedEmployee.clearance_items.length > 0 && (
                        <div className="space-y-1 text-sm">
                          {selectedEmployee.clearance_items.map((item: any) => (
                            <div key={item.id} className="flex items-center justify-between text-xs">
                              <span>{item.name}</span>
                              <Badge variant="outline" className={CLEARANCE_STATUS_CONFIG[item.status as keyof typeof CLEARANCE_STATUS_CONFIG]?.class}>
                                {CLEARANCE_STATUS_CONFIG[item.status as keyof typeof CLEARANCE_STATUS_CONFIG]?.label}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </Card>

                  <Card className="p-4">
                    <h4 className="font-medium mb-3">Final Settlement</h4>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span>Status</span>
                        <Badge variant="outline" className={CLEARANCE_STATUS_CONFIG[selectedEmployee.settlement_status as keyof typeof CLEARANCE_STATUS_CONFIG]?.class}>
                          {CLEARANCE_STATUS_CONFIG[selectedEmployee.settlement_status as keyof typeof CLEARANCE_STATUS_CONFIG]?.label}
                        </Badge>
                      </div>
                      {selectedEmployee.settlement_amount && (
                        <div className="flex items-center justify-between">
                          <span>Amount</span>
                          <span className="font-medium">{selectedEmployee.settlement_amount}</span>
                        </div>
                      )}
                      {selectedEmployee.settlement_date && (
                        <div className="flex items-center justify-between">
                          <span>Processed Date</span>
                          <span>{formatDateStr(selectedEmployee.settlement_date)}</span>
                        </div>
                      )}
                    </div>
                  </Card>
                </div>

                {selectedEmployee.assets && selectedEmployee.assets.length > 0 && (
                  <div>
                    <h4 className="font-medium mb-3">Assets to Return</h4>
                    <div className="space-y-2">
                      {selectedEmployee.assets.map((asset: any) => (
                        <Card key={asset.id} className="p-4 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <Package className="h-5 w-5 text-muted-foreground" />
                            <div>
                              <p className="font-medium">{asset.name}</p>
                              <p className="text-sm text-muted-foreground">Tag: {asset.tag}</p>
                            </div>
                          </div>
                          <Badge variant="outline" className={asset.returned ? statusBadgeClass("approved") : statusBadgeClass("warning")}>
                            {asset.returned ? "Returned" : "Pending"}
                          </Badge>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}

                {selectedEmployee.access_revocations && selectedEmployee.access_revocations.length > 0 && (
                  <div>
                    <h4 className="font-medium mb-3">Access Revocations</h4>
                    <div className="space-y-2">
                      {selectedEmployee.access_revocations.map((access: any) => (
                        <Card key={access.id} className="p-4 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <Key className="h-5 w-5 text-muted-foreground" />
                            <div>
                              <p className="font-medium">{access.system}</p>
                              <p className="text-sm text-muted-foreground">{access.type}</p>
                            </div>
                          </div>
                          <Badge variant="outline" className={access.revoked ? statusBadgeClass("approved") : statusBadgeClass("warning")}>
                            {access.revoked ? "Revoked" : "Active"}
                          </Badge>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-4 border-t flex justify-end gap-2">
                  {selectedEmployee.status !== "relieved" && selectedEmployee.status !== "cancelled" && (
                    <>
                      <Button variant="outline" onClick={() => handleUpdateStatus(selectedEmployee.id, "exit_interview_scheduled")}>
                        <Calendar className="mr-2 h-4 w-4" /> Schedule Interview
                      </Button>
                      <Button variant="outline" onClick={() => handleUpdateStatus(selectedEmployee.id, "clearance_in_progress")}>
                        <CheckCircle2 className="mr-2 h-4 w-4" /> Start Clearance
                      </Button>
                      <Button onClick={() => handleUpdateStatus(selectedEmployee.id, "relieved")}>
                        <UserCheck className="mr-2 h-4 w-4" /> Mark Relieved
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

function Calendar({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>;
}

function DollarSign({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>;
}

function UserCheck({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><polyline points="17 11 19 13 23 9" /></svg>;
}