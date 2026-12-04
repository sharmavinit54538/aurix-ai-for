import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { JobDescriptionView } from "@/features/admin/recruitment/components/JobDescriptionView";
import { JobQrModal } from "@/features/admin/recruitment/components/JobQrModal";
import { getJobApplicationUrl, getPublicJobUrl, getReferralUrl, sanitizePublicUrl } from "@/lib/publicUrl";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive, Copy, MapPin, Pencil, Save, Trash2, Users, X,
  Globe, ExternalLink, QrCode, Download, Search, ArrowRight,
  Pause, Play, AlertCircle, Building, Calendar, DollarSign,
  CalendarClock, UserPlus,
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, Cell, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useRecruitment } from "@/features/admin/recruitment/hooks/useRecruitment";
import { CandidateAvatar, fmtDate, fmtMoney } from "@/features/admin/recruitment/components/Bits";
import type { Job, JobStatus } from "@/features/admin/recruitment/types";
import { useAurix } from "@/lib/aurix-store";
import { api, apiInstance, getErrorMessage } from "@/api";
import { toast } from "sonner";
import type { LucideIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const CHART_COLORS = ["oklch(0.65 0.22 285)", "oklch(0.7 0.18 200)", "oklch(0.74 0.16 140)", "oklch(0.75 0.18 60)", "oklch(0.68 0.2 25)"];

interface PublishChannelRecord {
  channel_name: string;
  is_active: boolean;
  published_at?: string | null;
  last_updated?: string | null;
  url?: string | null;
}

function normalizePublishChannels(raw: unknown): PublishChannelRecord[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is PublishChannelRecord => Boolean(item && typeof item === "object"));
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    for (const key of ["channels", "items", "data"]) {
      if (Array.isArray(obj[key])) {
        return (obj[key] as unknown[]).filter(
          (item): item is PublishChannelRecord => Boolean(item && typeof item === "object"),
        );
      }
    }
  }
  return [];
}

export function JobDetailPage() {
  const { jobId } = useParams({ from: "/dashboard/recruitment/jobs/$jobId" });
  const navigate = useNavigate();

  const [job, setJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { candidates: allCandidates, offers, getJob, upsertJob } = useRecruitment();
  const applicants = useMemo(
    () =>
      allCandidates.filter(
        (c) =>
          c.jobId === jobId ||
          Boolean(c.applications?.some((app) => app.jobId === jobId)),
      ),
    [allCandidates, jobId],
  );

  // Tab State
  const [activeTab, setActiveTab] = useState<string>("overview");

  // Edit Form States
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Job | null>(null);

  // Applicants Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([]);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);

  const userRole = (useAurix().user?.role || "employee") as string;

  // Modal show/hide states
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [showCloseDialog, setShowCloseDialog] = useState(false);

  // Publish Channels state
  const [publishChannels, setPublishChannels] = useState<PublishChannelRecord[]>([]);
  const [loadingChannels, setLoadingChannels] = useState(false);

  // Export Applicants state
  const [exportFormat, setExportFormat] = useState<"csv" | "excel" | "pdf">("csv");
  const [exportFilter, setExportFilter] = useState("all");
  const [exporting, setExporting] = useState(false);

  // Duplicate Role states
  const [dupTitle, setDupTitle] = useState("");
  const [dupLocation, setDupLocation] = useState("");
  const [dupVacancies, setDupVacancies] = useState(1);
  const [dupMinSalary, setDupMinSalary] = useState("0");
  const [dupMaxSalary, setDupMaxSalary] = useState("0");
  const [duplicating, setDuplicating] = useState(false);

  // Close Position state
  const [closing, setClosing] = useState(false);
  const [isCopyingLink, setIsCopyingLink] = useState(false);

  const channelsRequestRef = useRef(0);

  const fetchPublishChannels = useCallback(
    async (options?: { silentError?: boolean }) => {
      if (!jobId) {
        setPublishChannels([]);
        setLoadingChannels(false);
        return;
      }

      const requestId = ++channelsRequestRef.current;
      setLoadingChannels(true);
      try {
        const res = await api.get<unknown>(`/jobs/${jobId}/publish`);
        if (requestId !== channelsRequestRef.current) return;
        const body = res as { success?: boolean; data?: unknown };
        if (body?.success && body.data !== undefined) {
          setPublishChannels(normalizePublishChannels(body.data));
        } else {
          setPublishChannels(normalizePublishChannels(res));
        }
      } catch (err: unknown) {
        if (requestId !== channelsRequestRef.current) return;
        if (!options?.silentError) {
          toast.error(getErrorMessage(err, "Failed to load publish channels."));
        }
      } finally {
        if (requestId === channelsRequestRef.current) {
          setLoadingChannels(false);
        }
      }
    },
    [jobId],
  );

  useEffect(() => {
    setPublishChannels([]);
    setEditing(false);
    setDraft(null);
    setSelectedCandidates([]);
    setShowPublishModal(false);
    setShowQrModal(false);
    setShowExportModal(false);
    setShowDuplicateModal(false);
    setShowCloseDialog(false);
  }, [jobId]);

  useEffect(() => {
    if (showPublishModal || activeTab === "publish") {
      void fetchPublishChannels();
    }
  }, [showPublishModal, activeTab, fetchPublishChannels]);

  useEffect(() => {
    if (showDuplicateModal && job) {
      setDupTitle(`${job.title || "Untitled Role"} (Copy)`);
      setDupLocation(job.location || "");
      setDupVacancies(job.vacancies || 1);
      setDupMinSalary(job.salaryMin ? String(job.salaryMin) : "0");
      setDupMaxSalary(job.salaryMax ? String(job.salaryMax) : "0");
    }
  }, [showDuplicateModal, job]);

  useEffect(() => {
    let active = true;
    async function fetchJob() {
      if (!jobId) {
        setJob(null);
        setError("Invalid job identifier.");
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      setJob(null);
      try {
        const data = await getJob(jobId);
        if (active) {
          setJob(data);
        }
      } catch (err: unknown) {
        if (active) {
          setError(getErrorMessage(err, "Failed to load job details."));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void fetchJob();
    return () => {
      active = false;
    };
  }, [jobId, getJob]);

  const filteredApplicants = useMemo(() => {
    const query = search.trim().toLowerCase();
    const targetStage = statusFilter.toLowerCase();
    return applicants.filter((c) => {
      const name = (c.name ?? "").toLowerCase();
      const email = (c.email ?? "").toLowerCase();
      const stage = (c.stage ?? "").toLowerCase();
      const matchSearch = !query || name.includes(query) || email.includes(query);
      const matchStatus = targetStage === "all" || stage === targetStage;
      return matchSearch && matchStatus;
    });
  }, [applicants, search, statusFilter]);

  // Last 7 days real application flow calculation from applicant appliedAt dates
  // Declared unconditionally before early returns to preserve React Hook ordering across renders.
  const dailyFlowData = useMemo(() => {
    const days: { dateStr: string; name: string; apps: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split("T")[0];
      const dayName = d.toLocaleDateString("en-US", { weekday: "short" });
      days.push({ dateStr, name: dayName, apps: 0 });
    }

    applicants.forEach((c) => {
      const dateVal = c.appliedAt;
      if (!dateVal) return;
      const parsed = new Date(dateVal);
      if (Number.isNaN(parsed.getTime())) return;
      const itemDate = parsed.toISOString().split("T")[0];
      const target = days.find((d) => d.dateStr === itemDate);
      if (target) {
        target.apps += 1;
      }
    });

    return days;
  }, [applicants]);

  const hasFlowActivity = useMemo(
    () => dailyFlowData.some((d) => d.apps > 0),
    [dailyFlowData],
  );

  const sourcingBreakdownData = useMemo(() => {
    const counts = new Map<string, number>();
    applicants.forEach((c) => {
      const rawSource = (c.source ?? "").trim();
      const label = rawSource || "Direct";
      counts.set(label, (counts.get(label) ?? 0) + 1);
    });
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  }, [applicants]);

  if (loading) {
    return (
      <div className="flex min-h-[400px] flex-col items-center justify-center text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <p className="mt-2 text-sm text-muted-foreground">Loading job details...</p>
      </div>
    );
  }

  if (error || !job) {
    return (
      <div className="flex min-h-[400px] flex-col items-center justify-center text-center">
        <AlertCircle className="mb-4 h-12 w-12 text-destructive" />
        <h3 className="text-lg font-semibold">Job Posting Not Found</h3>
        <p className="text-sm text-muted-foreground mt-1">{error || "The requested job posting could not be found."}</p>
        <Button className="mt-4" asChild>
          <Link to="/dashboard/recruitment/jobs">Back to Jobs List</Link>
        </Button>
      </div>
    );
  }

  function startEdit() {
    if (!job) return;
    setDraft({ ...job });
    setEditing(true);
  }

  function cancelEdit() {
    setDraft(null);
    setEditing(false);
  }

  async function save() {
    if (!draft) return;
    try {
      await upsertJob(draft);
      setJob(draft);
      setEditing(false);
      toast.success("Job details updated.");
    } catch (err: unknown) {
      toast.error(`Failed to save job changes: ${getErrorMessage(err, "Unknown error")}`);
    }
  }

  const handleToggleChannel = async (channelName: string, currentStatus: boolean) => {
    try {
      const newStatus = !currentStatus;
      const res = await api.post<unknown>(`/jobs/${jobId}/publish`, {
        channel_name: channelName,
        is_active: newStatus,
      });
      const body = res as { success?: boolean; data?: PublishChannelRecord };
      if (body?.success && body.data) {
        const updatedRecord = body.data;
        setPublishChannels((prev) => {
          const exists = prev.some((c) => c.channel_name === channelName);
          const updated = exists
            ? prev.map((c) => (c.channel_name === channelName ? updatedRecord : c))
            : [...prev, updatedRecord];
          const anyActive = updated.some((c) => c.is_active);
          setJob((prevJob) =>
            prevJob ? { ...prevJob, status: (anyActive ? "active" : "draft") as JobStatus } : prevJob,
          );
          return updated;
        });
        toast.success(`${channelName.replace("_", " ").toUpperCase()} ${newStatus ? "published" : "unpublished"} successfully!`);
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to update channel status."));
    }
  };

  const handleCopySourcingLink = async () => {
    setIsCopyingLink(true);
    try {
      let applyUrl = "";
      try {
        const res = await api.get<{ data?: { url?: string }; url?: string }>(`/jobs/${jobId}/sourcing-link`);
        const serverUrl = res.data?.url || res?.url;
        if (serverUrl) {
          applyUrl = sanitizePublicUrl(serverUrl);
        }
      } catch {
        applyUrl = getJobApplicationUrl(jobId);
      }
      if (!applyUrl) {
        applyUrl = getJobApplicationUrl(jobId);
      }
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(applyUrl);
      }
      toast.success("Job application link copied to clipboard!");
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to copy sourcing link."));
    } finally {
      setIsCopyingLink(false);
    }
  };

  const handleExportApplicants = async () => {
    setExporting(true);
    try {
      const res = await apiInstance.get(`/jobs/${jobId}/applicants/export`, {
        params: { format: exportFormat, filter: exportFilter },
        responseType: "blob",
      });

      const blob = res.data instanceof Blob ? res.data : new Blob([res.data]);
      if (typeof window !== "undefined" && typeof document !== "undefined") {
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = downloadUrl;
        const ext = exportFormat === "excel" ? "xlsx" : exportFormat;
        link.setAttribute("download", `job_${jobId}_applicants_${exportFilter}.${ext}`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(downloadUrl);
      }

      toast.success("Applicants exported successfully!");
      setShowExportModal(false);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to export applicants."));
    } finally {
      setExporting(false);
    }
  };

  const handleCreateDuplicate = async () => {
    setDuplicating(true);
    try {
      const res = await api.post<{ success?: boolean; data?: { id?: string }; message?: string }>(
        `/jobs/${jobId}/duplicate`,
        {
          title: dupTitle,
          location: dupLocation,
          vacancies: dupVacancies,
          min_salary: parseFloat(dupMinSalary) || 0,
          max_salary: parseFloat(dupMaxSalary) || 0,
        },
      );
      if (res.success && res.data?.id) {
        toast.success("Job duplicated successfully!");
        setShowDuplicateModal(false);
        navigate({ to: `/dashboard/recruitment/jobs/${res.data.id}` });
      } else {
        throw new Error(res.message || "Duplication failed.");
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to duplicate job."));
    } finally {
      setDuplicating(false);
    }
  };

  const handleConfirmCloseJob = async () => {
    setClosing(true);
    try {
      const res = await api.post<{ success?: boolean; message?: string }>(`/jobs/${jobId}/close`);
      if (res.success) {
        setJob((prev) => (prev ? { ...prev, status: "closed" as JobStatus } : null));
        toast.success("Job closed successfully!");
        setShowCloseDialog(false);
      } else {
        throw new Error(res.message || "Failed to close job.");
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to close job."));
    } finally {
      setClosing(false);
    }
  };

  const isJobActive = ["published", "active"].includes((job.status ?? "").toLowerCase());

  const togglePause = async () => {
    if (!job) return;
    try {
      if (isJobActive) {
        const res = await api.post<{ success?: boolean }>(`/jobs/${jobId}/draft`);
        if (res.success) {
          try {
            const refreshed = await getJob(jobId);
            setJob(refreshed);
          } catch {
            setJob((prev) => (prev ? { ...prev, status: "draft" as JobStatus } : prev));
          }
          toast.success("Job paused and set to Draft.");
        }
      } else {
        const res = await api.post<{ success?: boolean }>(`/jobs/${jobId}/publish`, {
          channel_name: "career_site",
          is_active: true,
        });
        if (res.success) {
          const data = await getJob(jobId);
          setJob(data);
          toast.success("Job published on Career Site.");
        }
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to update job status."));
    }
  };

  const remove = async () => {
    if (!job) return;
    if (typeof window === "undefined" || window.confirm("Delete this job? This cannot be undone.")) {
      try {
        const res = await api.delete<{ success?: boolean; message?: string }>(`/jobs/${jobId}`);
        if (res.success) {
          toast.success("Job deleted successfully!");
          navigate({ to: "/dashboard/recruitment/jobs" });
        } else {
          throw new Error(res.message || "Delete failed.");
        }
      } catch (err: unknown) {
        toast.error(getErrorMessage(err, "Failed to delete job."));
      }
    }
  };

  // Copy helper
  function copyToClipboard(txt: string, label: string) {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      toast.error("Clipboard unavailable in this environment.");
      return;
    }
    void navigator.clipboard.writeText(txt).then(
      () => {
        setCopiedLink(label);
        setTimeout(() => setCopiedLink(null), 2000);
      },
      () => {
        toast.error("Failed to copy link.");
      },
    );
  }

  // KPI calculations derived strictly from Redux/backend records (no hardcoded placeholders)
  const rawViews =
    (job as unknown as Record<string, unknown> | null)?.views ??
    (job as unknown as Record<string, unknown> | null)?.total_views;
  const totalViews = typeof rawViews === "number" ? rawViews : null;
  const shortlistedCount = applicants.filter((c) => ["assessment", "interview", "technical", "hr"].includes(c.stage)).length;
  const interviewedCount = applicants.filter((c) => ["interview", "technical"].includes(c.stage)).length;
  const offersSent = offers.filter((o) => o.jobId === jobId).length;
  const hiredCount = applicants.filter((c) => c.stage === "hired").length;
  const conversionRate = applicants.length ? ((hiredCount / applicants.length) * 100).toFixed(0) : "0";
  const jobStatusLower = (job.status ?? "draft").toLowerCase();

  return (
    <>

      {/* Greenhouse Enterprise Header */}
      <div className="relative mb-6 rounded-2xl border border-border bg-card/40 p-6 backdrop-blur-xl">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
                {editing ? "Editing Details" : job.title}
              </h1>
              <Badge variant="outline" className={`capitalize font-semibold border ${
                job.status === "active" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500" :
                job.status === "draft" ? "border-sky-500/30 bg-sky-500/10 text-sky-500" :
                "border-muted bg-muted/40 text-muted-foreground"
              }`}>
                {job.status}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-y-1.5 gap-x-4 text-xs text-muted-foreground">
              <span className="flex items-center"><Building className="mr-1.5 h-3.5 w-3.5" />{job.department}</span>
              <span className="flex items-center"><MapPin className="mr-1.5 h-3.5 w-3.5" />{job.location} ({job.workMode})</span>
              <span className="flex items-center"><Calendar className="mr-1.5 h-3.5 w-3.5" />{job.employmentType}</span>
              {job.salaryMin > 0 || job.salaryMax > 0 ? (
                <span className="flex items-center">
                  <DollarSign className="mr-1.5 h-3.5 w-3.5" />
                  {fmtMoney(job.salaryMin, job.currency || "INR")} – {fmtMoney(job.salaryMax, job.currency || "INR")}
                </span>
              ) : (
                <span className="flex items-center text-muted-foreground">
                  <DollarSign className="mr-1.5 h-3.5 w-3.5" />
                  Compensation Not Disclosed
                </span>
              )}
            </div>
            {!editing && (
              <div className="grid grid-cols-2 gap-4 pt-2 md:grid-cols-4">
                <div className="rounded-lg bg-background/50 p-2.5">
                  <span className="text-[10px] text-muted-foreground block uppercase">Hiring Manager</span>
                  <span className="text-xs font-semibold text-foreground">{job.hiringManager || "HM Team"}</span>
                </div>
                <div className="rounded-lg bg-background/50 p-2.5">
                  <span className="text-[10px] text-muted-foreground block uppercase">Recruiter</span>
                  <span className="text-xs font-semibold text-foreground">{job.recruiter || "Talent Team"}</span>
                </div>
                <div className="rounded-lg bg-background/50 p-2.5">
                  <span className="text-[10px] text-muted-foreground block uppercase">Open Positions</span>
                  <span className="text-xs font-semibold text-foreground">{job.vacancies}</span>
                </div>
                <div className="rounded-lg bg-background/50 p-2.5">
                  <span className="text-[10px] text-muted-foreground block uppercase">Total Applicants</span>
                  <span className="text-xs font-semibold text-foreground">{applicants.length}</span>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 md:self-start">
            {editing ? (
              <>
                <Button variant="outline" size="sm" onClick={cancelEdit}><X className="mr-1.5 h-4 w-4" />Cancel</Button>
                <Button size="sm" onClick={save}><Save className="mr-1.5 h-4 w-4" />Save Details</Button>
              </>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={startEdit}><Pencil className="mr-1.5 h-4 w-4" />Edit</Button>
                <Button variant="outline" size="sm" onClick={() => setShowDuplicateModal(true)}><Copy className="mr-1.5 h-4 w-4" />Duplicate</Button>
                <Button variant="outline" size="sm" onClick={togglePause}>
                  {isJobActive ? <Pause className="mr-1.5 h-4 w-4" /> : <Play className="mr-1.5 h-4 w-4" />}
                  {isJobActive ? "Pause" : "Activate"}
                </Button>
                {jobStatusLower !== "closed" && userRole.toLowerCase() !== "recruiter" && userRole.toLowerCase() !== "employee" && (
                  <Button variant="outline" size="sm" onClick={() => setShowCloseDialog(true)}><Archive className="mr-1.5 h-4 w-4" />Close Job</Button>
                )}
                {["admin", "hr_admin", "hr", "tenant_admin", "org_admin"].includes(userRole.toLowerCase()) && (
                  <Button variant="outline" size="sm" onClick={remove} className="text-destructive hover:bg-destructive/10 hover:text-destructive">
                    <Trash2 className="mr-1.5 h-4 w-4" />Delete
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <div className="mb-6 flex border-b border-border">
        {[
          { key: "overview", label: "Overview" },
          { key: "applicants", label: `Applicants (${applicants.length})` },
          { key: "publish", label: "Publish Channels" },
          { key: "links", label: "Job Links" },
          { key: "analytics", label: "Analytics" },
          { key: "activity", label: "Activity Logs" },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`px-4 py-3 text-sm font-semibold border-b-2 transition-all ${
              activeTab === t.key
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
        {/* Left Side Tab Contents */}
        <div className="space-y-6">
          {/* TAB 1: OVERVIEW */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              {editing ? (
                <div className="space-y-4 rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
                  <div className="grid grid-cols-2 gap-4">
                    <FieldRow label="Title"><Input value={draft!.title} onChange={(e) => setDraft({ ...draft!, title: e.target.value })} /></FieldRow>
                    <FieldRow label="Department"><Input value={draft!.department} onChange={(e) => setDraft({ ...draft!, department: e.target.value })} /></FieldRow>
                  </div>
                  <FieldRow label="Description"><Textarea rows={6} value={draft!.description} onChange={(e) => setDraft({ ...draft!, description: e.target.value })} /></FieldRow>
                  <div className="grid grid-cols-3 gap-4">
                    <FieldRow label="Min Salary"><Input type="number" value={draft!.salaryMin} onChange={(e) => setDraft({ ...draft!, salaryMin: Number(e.target.value) })} /></FieldRow>
                    <FieldRow label="Max Salary"><Input type="number" value={draft!.salaryMax} onChange={(e) => setDraft({ ...draft!, salaryMax: Number(e.target.value) })} /></FieldRow>
                    <FieldRow label="Vacancies"><Input type="number" value={draft!.vacancies} onChange={(e) => setDraft({ ...draft!, vacancies: Number(e.target.value) })} /></FieldRow>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Section title="Company Info" icon={Building}>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        OFC360 Inc. is a high-growth HR Technology platforms enterprise. This job role resides in our main operations product division.
                      </p>
                    </Section>

                    <Section title="Expectations & Joining" icon={Calendar}>
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between"><span>Joining Date:</span><span className="font-semibold">Immediate / Within 30 days</span></div>
                        <div className="flex justify-between"><span>Required Docs:</span><span className="font-semibold">Resume, Portfolio, Degree Certificate</span></div>
                      </div>
                    </Section>
                  </div>

                  {/* Professional Job Description View — renders structured JD or plain text */}
                  <JobDescriptionView
                    description={job.description}
                    fallback={{
                      responsibilities: job.responsibilities,
                      requirements: job.requirements,
                      benefits: job.benefits,
                      location: job.location,
                      workMode: job.workMode,
                      employmentType: job.employmentType,
                      department: job.department,
                      experience: job.experience,
                      skills: job.skills,
                    }}
                  />
                </>
              )}
            </div>
          )}

          {/* TAB 2: APPLICANTS */}
          {activeTab === "applicants" && (
            <div className="space-y-4">
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/25 p-3 backdrop-blur-xl">
                <div className="flex flex-1 items-center gap-2 max-w-sm">
                  <Search className="h-4 w-4 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search candidate by name or email..."
                    className="h-8 border-border text-xs"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs"
                  >
                    <option value="all">All Stages</option>
                    <option value="applied">Applied</option>
                    <option value="screening">Screening</option>
                    <option value="assessment">Assessment</option>
                    <option value="interview">Interview</option>
                    <option value="hired">Hired</option>
                    <option value="rejected">Rejected</option>
                  </select>
                  <Button variant="outline" size="sm" onClick={() => { setExportFormat("csv"); setShowExportModal(true); }} className="h-8 text-xs">
                    <Download className="mr-1.5 h-3.5 w-3.5" />Export CSV
                  </Button>
                </div>
              </div>

              {/* Data Table */}
              <div className="overflow-hidden rounded-xl border border-border bg-card/60 backdrop-blur-xl">
                {filteredApplicants.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-12 text-center">
                    <Users className="mb-4 h-12 w-12 text-muted-foreground/30 animate-pulse" />
                    <h4 className="font-semibold text-sm">No Applicants Found</h4>
                    <p className="text-xs text-muted-foreground max-w-xs mt-1">
                      No applications match the active filters or search criteria.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-border bg-background/50 text-[10px] uppercase tracking-wider text-muted-foreground">
                          <th className="p-3 w-8">
                            <input
                              type="checkbox"
                              checked={filteredApplicants.length > 0 && selectedCandidates.length === filteredApplicants.length}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedCandidates(filteredApplicants.map(c => c.id));
                                else setSelectedCandidates([]);
                              }}
                              className="rounded border-border"
                            />
                          </th>
                          <th className="p-3">Candidate</th>
                          <th className="p-3">Contact</th>
                          <th className="p-3">Experience</th>
                          <th className="p-3">Current Company</th>
                          <th className="p-3">Applied</th>
                          <th className="p-3">Stage</th>
                          <th className="p-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredApplicants.map((c) => (
                          <tr key={c.id} className="border-b border-border/60 hover:bg-accent/20">
                            <td className="p-3">
                              <input
                                type="checkbox"
                                checked={selectedCandidates.includes(c.id)}
                                onChange={(e) => {
                                  if (e.target.checked) setSelectedCandidates([...selectedCandidates, c.id]);
                                  else setSelectedCandidates(selectedCandidates.filter(id => id !== c.id));
                                }}
                                className="rounded border-border"
                              />
                            </td>
                            <td className="p-3">
                              <div className="flex items-center gap-2">
                                <CandidateAvatar name={c.name} size={30} />
                                <div>
                                  <Link to="/dashboard/recruitment/candidates/$candidateId" params={{ candidateId: c.id }} className="font-semibold text-foreground hover:underline">
                                    {c.name}
                                  </Link>
                                  <span className="text-[10px] text-muted-foreground block mt-0.5">ATS: {c.atsScore}/100</span>
                                </div>
                              </div>
                            </td>
                            <td className="p-3 space-y-0.5">
                              <span className="block">{c.email}</span>
                              <span className="text-muted-foreground block">{c.phone}</span>
                            </td>
                            <td className="p-3">{c.yearsExperience} yrs</td>
                            <td className="p-3">{c.currentCompany || "—"}</td>
                            <td className="p-3">{fmtDate(c.appliedAt)}</td>
                            <td className="p-3">
                              <Badge variant="outline" className="capitalize text-[10px]">
                                {c.stage}
                              </Badge>
                            </td>
                            <td className="p-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
                                  <Link to="/dashboard/recruitment/candidates/$candidateId" params={{ candidateId: c.id }} title="View Profile">
                                    <ArrowRight className="h-4 w-4" />
                                  </Link>
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: PUBLISH CHANNELS */}
          {activeTab === "publish" && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-semibold">Job Distribution Center</h3>
                  <p className="text-xs text-muted-foreground">Distribute and synchronize this role across available channels.</p>
                </div>
              </div>

              {loadingChannels ? (
                <div className="flex flex-col items-center justify-center p-8 space-y-2">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  <p className="text-xs text-muted-foreground">Fetching publish channels...</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {[
                    { key: "career_site", label: "Company Career Page", desc: "Host on your public career website" },
                    { key: "public_link", label: "Public Apply Link", desc: "Shareable application URL for external job boards" },
                    { key: "internal_portal", label: "Employee Referral Portal", desc: "Internal employee sourcing portal" },
                  ].map((chanDef) => {
                    const chanObj = publishChannels.find((c) => c.channel_name === chanDef.key) || {
                      channel_name: chanDef.key,
                      is_active: false,
                      published_at: null,
                      last_updated: null,
                      url: "",
                    };
                    const chanUrl = chanObj.url
                      ? sanitizePublicUrl(chanObj.url)
                      : chanDef.key === "career_site"
                      ? "/careers"
                      : getJobApplicationUrl(jobId);

                    return (
                      <div key={chanDef.key} className="flex flex-col justify-between rounded-xl border border-border bg-card/50 p-4">
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-semibold text-sm text-foreground">{chanDef.label}</span>
                            <Badge
                              variant="outline"
                              className={`text-[10px] ${
                                chanObj.is_active
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                                  : "border-border text-muted-foreground"
                              }`}
                            >
                              {chanObj.is_active ? "Connected / Published" : "Not Connected"}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground leading-relaxed">{chanDef.desc}</p>
                        </div>

                        <div className="flex items-center justify-between border-t border-border/60 pt-3 mt-4 text-[10px] text-muted-foreground">
                          <span>
                            {chanObj.published_at
                              ? `Published: ${new Date(chanObj.published_at).toLocaleDateString()}`
                              : "Status: Inactive"}
                          </span>
                          <div className="flex items-center gap-2">
                            {chanObj.is_active && (
                              <>
                                <Button variant="outline" size="sm" asChild className="h-7 px-2 text-[10px]">
                                  <a href={chanUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1">
                                    <ExternalLink className="h-3 w-3" /> Visit
                                  </a>
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => copyToClipboard(chanUrl, chanDef.key)}
                                  className="h-7 px-2 text-[10px]"
                                >
                                  <Copy className="h-3 w-3 mr-1" /> {copiedLink === chanDef.key ? "Copied!" : "Copy"}
                                </Button>
                              </>
                            )}
                            <Button
                              variant={chanObj.is_active ? "destructive" : "default"}
                              size="sm"
                              onClick={() => handleToggleChannel(chanDef.key, chanObj.is_active)}
                              className="h-7 px-3 text-[10px]"
                            >
                              {chanObj.is_active ? "Disconnect" : "Publish Channel"}
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: JOB LINKS */}
          {activeTab === "links" && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-sm font-semibold">Promotional & Sourcing Links</h3>
                <p className="text-xs text-muted-foreground">Copy pre-configured referral, outreach, or public board URLs.</p>
              </div>

              <div className="space-y-4">
                {[
                  { label: "Public Job Application URL", url: getJobApplicationUrl(jobId) },
                  { label: "Public Career Site URL", url: getPublicJobUrl(jobId) },
                  { label: "Internal Employee Referral Link", url: getReferralUrl(jobId) },
                ].map((linkItem) => (
                  <div key={linkItem.label} className="rounded-xl border border-border bg-card/40 p-4">
                    <span className="text-xs font-semibold block mb-2">{linkItem.label}</span>
                    <div className="flex gap-2">
                      <Input value={linkItem.url} readOnly className="h-9 text-xs bg-background/50 border-border" />
                      <Button size="sm" variant="outline" className="h-9 px-3 shrink-0" onClick={() => copyToClipboard(linkItem.url, linkItem.label)}>
                        {copiedLink === linkItem.label ? "Copied!" : "Copy"}
                      </Button>
                    </div>
                  </div>
                ))}

                <div className="rounded-xl border border-border bg-card/40 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold block">QR Code Sourcing Asset</span>
                      <span className="text-[10px] text-muted-foreground mt-0.5">Generate printable and shareable QR codes linking directly to the job apply page.</span>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => setShowQrModal(true)}>
                      <QrCode className="mr-1.5 h-4 w-4" />Generate Job QR Code
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: ANALYTICS */}
          {activeTab === "analytics" && (
            <div className="space-y-6">
              {/* Small telemetry counters */}
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {[
                  { label: "Job Views", value: totalViews ?? "—", suffix: "", icon: Globe },
                  { label: "Applications", value: applicants.length, suffix: "", icon: Users },
                  { label: "Interviewed", value: interviewedCount, suffix: "", icon: CalendarClock },
                  { label: "Hired Rate", value: conversionRate, suffix: "%", icon: UserPlus },
                ].map((k) => {
                  const I = k.icon;
                  return (
                    <div key={k.label} className="rounded-xl border border-border bg-card/60 p-4">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{k.label}</span>
                        <I className="h-4 w-4 text-muted-foreground/50" />
                      </div>
                      <div className="text-xl font-bold text-foreground">
                        {k.value}{k.suffix}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Funnel chart and per day area chart */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-border bg-card/60 p-4">
                  <span className="text-xs font-semibold block mb-4">Daily Application Flow (Last 7 Days)</span>
                  {hasFlowActivity ? (
                    <div className="h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={dailyFlowData}>
                          <defs>
                            <linearGradient id="colorApps" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="var(--color-primary, oklch(0.65 0.22 285))" stopOpacity={0.4}/>
                              <stop offset="95%" stopColor="var(--color-primary, oklch(0.65 0.22 285))" stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.2 0.05 240 / 0.3)" />
                          <XAxis dataKey="name" stroke="oklch(0.5 0.05 240)" fontSize={10} />
                          <YAxis stroke="oklch(0.5 0.05 240)" fontSize={10} allowDecimals={false} />
                          <Tooltip />
                          <Area type="monotone" dataKey="apps" stroke="var(--color-primary, oklch(0.65 0.22 285))" fillOpacity={1} fill="url(#colorApps)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="h-60 flex flex-col items-center justify-center text-center p-4 border border-dashed border-border rounded-lg bg-card/30">
                      <Users className="h-8 w-8 text-muted-foreground/40 mb-2" />
                      <p className="text-xs font-semibold text-foreground">No applications recorded</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">No applicants have applied in the past 7 days for this position.</p>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-border bg-card/60 p-4">
                  <span className="text-xs font-semibold block mb-4">Sourcing Channels Breakdown</span>
                  {sourcingBreakdownData.length > 0 ? (
                    <div className="h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={sourcingBreakdownData}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            dataKey="value"
                          >
                            {sourcingBreakdownData.map((entry, index) => (
                              <Cell key={`cell-${entry.name}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend verticalAlign="bottom" height={36} iconSize={10} fontSize={10} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="h-60 flex flex-col items-center justify-center text-center p-4 border border-dashed border-border rounded-lg bg-card/30">
                      <Users className="h-8 w-8 text-muted-foreground/40 mb-2" />
                      <p className="text-xs font-semibold text-foreground">No sourcing data recorded</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">Applicant source breakdown will appear once applications are received.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: ACTIVITY LOGS */}
          {activeTab === "activity" && (
            <div className="space-y-6">
              {/* Job Comments Notice */}
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-2 text-xs">
                <div className="font-semibold text-foreground">
                  Job-level Internal Notes Unavailable (Backend Blocker)
                </div>
                <p className="text-muted-foreground">
                  The backend API currently persists internal notes per candidate (
                  <code>/api/v1/crm/notes</code>) rather than per job posting. Open any candidate profile
                  to record persistent CRM notes.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Right Sticky Sidebar Quick Actions */}
        <aside className="space-y-4 lg:sticky lg:top-4">
          <div className="rounded-2xl border border-border bg-card/60 p-4 backdrop-blur-xl space-y-4">
            <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold block">Quick Actions</span>
            
            <div className="flex flex-col gap-2">
              <Button size="sm" variant="outline" className="w-full text-xs justify-start" onClick={() => setShowPublishModal(true)}>
                <Globe className="mr-2 h-4 w-4" />Publish Channels
              </Button>
              <Button size="sm" variant="outline" className="w-full text-xs justify-start" onClick={handleCopySourcingLink} disabled={isCopyingLink}>
                <Copy className="mr-2 h-4 w-4" />
                {isCopyingLink ? "Fetching..." : "Copy Sourcing Link"}
              </Button>
              <Button size="sm" variant="outline" className="w-full text-xs justify-start" onClick={() => setShowQrModal(true)}>
                <QrCode className="mr-2 h-4 w-4" />Generate Job QR Code
              </Button>
              <Button size="sm" variant="outline" className="w-full text-xs justify-start" onClick={() => setShowExportModal(true)}>
                <Download className="mr-2 h-4 w-4" />Export Applicants
              </Button>
              <Button size="sm" variant="outline" className="w-full text-xs justify-start" onClick={() => setShowDuplicateModal(true)}>
                <Copy className="mr-2 h-4 w-4" />Duplicate Role
              </Button>
              {["admin", "hr_admin", "hr", "tenant_admin", "org_admin", "manager", "hiring_manager"].includes(
                userRole.toLowerCase(),
              ) && (
                <Button size="sm" variant="outline" className="w-full text-xs justify-start text-destructive hover:bg-destructive/15" onClick={() => setShowCloseDialog(true)}>
                  <Archive className="mr-2 h-4 w-4" />Close Position
                </Button>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card/60 p-4 backdrop-blur-xl">
            <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold block mb-3">Pipeline Health</span>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between"><span>Shortlisted</span><span className="font-semibold">{shortlistedCount}</span></div>
              <div className="flex justify-between"><span>Interviewed</span><span className="font-semibold">{interviewedCount}</span></div>
              <div className="flex justify-between"><span>Offers Sent</span><span className="font-semibold">{offersSent}</span></div>
              <div className="flex justify-between"><span>Hires Count</span><span className="font-semibold">{hiredCount}</span></div>
            </div>
          </div>
        </aside>
      </div>

      {/* Publish Channels Modal */}
      <Dialog open={showPublishModal} onOpenChange={setShowPublishModal}>
        <DialogContent className="max-w-md bg-card/90 backdrop-blur-xl border border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Globe className="h-5 w-5 text-primary animate-pulse" />
              Publish Channels
            </DialogTitle>
            <DialogDescription>
              Control where your job posting is active. Generating a channel automatically registers a unique applicant-facing link.
            </DialogDescription>
          </DialogHeader>

          {loadingChannels ? (
            <div className="flex flex-col items-center justify-center p-8 space-y-2">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              <p className="text-xs text-muted-foreground">Fetching publish channels...</p>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              {["career_site", "public_link", "internal_portal"].map((chanName) => {
                const chanObj = publishChannels.find(c => c.channel_name === chanName) || {
                  channel_name: chanName,
                  is_active: false,
                  published_at: null,
                  last_updated: null,
                  url: ""
                };
                
                const label = chanName === "career_site" ? "Company Career Site" :
                             chanName === "public_link" ? "Public Apply Link" :
                             "Internal Hiring Portal";
                             
                const desc = chanName === "career_site" ? "Publish to public careers directory." :
                             chanName === "public_link" ? "Create a shareable url for job boards." :
                             "Internal portal for employee referrals.";

                return (
                  <div key={chanName} className="rounded-xl border border-border bg-background/50 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-sm font-semibold text-foreground block">{label}</span>
                        <span className="text-[11px] text-muted-foreground block">{desc}</span>
                      </div>
                      <Switch 
                        checked={chanObj.is_active} 
                        onCheckedChange={() => handleToggleChannel(chanName, chanObj.is_active)}
                      />
                    </div>
                    {chanObj.is_active && (
                      <div className="pt-2 border-t border-border/50 flex flex-col gap-1.5 text-xs text-muted-foreground">
                        <div className="flex justify-between">
                          <span>Status:</span>
                          <span className="font-semibold text-emerald-500 flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-ping" />
                            Active
                          </span>
                        </div>
                        {chanObj.published_at && (
                          <div className="flex justify-between">
                            <span>Published At:</span>
                            <span>{new Date(chanObj.published_at).toLocaleDateString()}</span>
                          </div>
                        )}
                        {chanObj.url && (
                          <div className="flex items-center justify-between gap-2 mt-1">
                            <span className="truncate max-w-[200px] text-primary underline text-[10px]">
                              {sanitizePublicUrl(chanObj.url)}
                            </span>
                            <div className="flex items-center gap-1">
                              <Button 
                                size="icon" 
                                variant="ghost" 
                                className="h-6 w-6 text-muted-foreground" 
                                onClick={() => copyToClipboard(sanitizePublicUrl(chanObj.url || ""), `modal-${chanName}`)}
                              >
                                <Copy className="h-3 w-3" />
                              </Button>
                              <Button 
                                size="sm" 
                                variant="outline" 
                                className="h-6 text-[10px] px-2"
                                asChild
                              >
                                <a href={sanitizePublicUrl(chanObj.url || "")} target="_blank" rel="noreferrer">Visit</a>
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <DialogFooter>
            <Button size="sm" onClick={() => setShowPublishModal(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Job QR Code Modal */}
      <JobQrModal
        open={showQrModal}
        onOpenChange={setShowQrModal}
        jobId={jobId}
        jobTitle={job?.title}
      />

      {/* Export Applicants Modal */}
      <Dialog open={showExportModal} onOpenChange={setShowExportModal}>
        <DialogContent className="max-w-sm bg-card/90 backdrop-blur-xl border border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="h-5 w-5 text-primary" />
              Export Applicants
            </DialogTitle>
            <DialogDescription>
              Export candidate applications. Select your desired format and filtering criteria.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3">
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Format</Label>
              <Select value={exportFormat} onValueChange={(val) => setExportFormat(val as "csv" | "excel" | "pdf")}>
                <SelectTrigger className="w-full bg-background/50">
                  <SelectValue placeholder="Select format" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="csv">CSV Spreadsheet (.csv)</SelectItem>
                  <SelectItem value="excel">Excel Document (.xlsx)</SelectItem>
                  <SelectItem value="pdf">PDF Document (.pdf)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Pipeline Stage Filter</Label>
              <Select value={exportFilter} onValueChange={setExportFilter}>
                <SelectTrigger className="w-full bg-background/50">
                  <SelectValue placeholder="Select stage" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Applicants</SelectItem>
                  <SelectItem value="shortlisted">Shortlisted Candidates</SelectItem>
                  <SelectItem value="interviewed">Interviewed Candidates</SelectItem>
                  <SelectItem value="rejected">Rejected Candidates</SelectItem>
                  <SelectItem value="selected">Selected/Hired Candidates</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setShowExportModal(false)}>Cancel</Button>
            <Button size="sm" onClick={handleExportApplicants} disabled={exporting}>
              {exporting ? "Exporting..." : "Download Export"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Duplicate Role Modal */}
      <Dialog open={showDuplicateModal} onOpenChange={setShowDuplicateModal}>
        <DialogContent className="max-w-md bg-card/90 backdrop-blur-xl border border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Copy className="h-5 w-5 text-primary" />
              Duplicate Role
            </DialogTitle>
            <DialogDescription>
              Copy settings and fields of this role to a new job posting. Edit fields to customize.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Job Title</Label>
              <Input value={dupTitle} onChange={(e) => setDupTitle(e.target.value)} placeholder="e.g. Frontend Developer" />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Location</Label>
              <Input value={dupLocation} onChange={(e) => setDupLocation(e.target.value)} placeholder="e.g. Bangalore, Jaipur, Remote" />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-1 space-y-1">
                <Label className="text-xs font-semibold">Openings</Label>
                <Input type="number" min={1} value={dupVacancies} onChange={(e) => setDupVacancies(parseInt(e.target.value) || 1)} />
              </div>
              <div className="col-span-1 space-y-1">
                <Label className="text-xs font-semibold">Min Salary</Label>
                <Input type="number" value={dupMinSalary} onChange={(e) => setDupMinSalary(e.target.value)} />
              </div>
              <div className="col-span-1 space-y-1">
                <Label className="text-xs font-semibold">Max Salary</Label>
                <Input type="number" value={dupMaxSalary} onChange={(e) => setDupMaxSalary(e.target.value)} />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setShowDuplicateModal(false)}>Cancel</Button>
            <Button size="sm" onClick={handleCreateDuplicate} disabled={duplicating}>
              {duplicating ? "Duplicating..." : "Create Duplicate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Close Position Confirmation Dialog */}
      <Dialog open={showCloseDialog} onOpenChange={setShowCloseDialog}>
        <DialogContent className="max-w-sm bg-card/90 backdrop-blur-xl border border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Archive className="h-5 w-5" />
              Close Position?
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to close this position? This will deactivate all active publish channels and prevent any new applications.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="mt-4">
            <Button size="sm" variant="outline" onClick={() => setShowCloseDialog(false)}>Cancel</Button>
            <Button size="sm" variant="destructive" onClick={handleConfirmCloseJob} disabled={closing}>
              {closing ? "Closing..." : "Close Position"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Section({ title, children, icon: Icon }: { title: string; children: React.ReactNode; icon: LucideIcon }) {
  return (
    <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
      <h3 className="mb-3 font-display text-sm font-semibold flex items-center gap-2">
        <Icon className="h-4 w-4 text-muted-foreground" />{title}
      </h3>
      {children}
    </div>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="mb-1.5 block text-xs uppercase tracking-wider text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

