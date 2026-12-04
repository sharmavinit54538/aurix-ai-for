import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  Eye,
  FilePlus2,
  Loader2,
  Paperclip,
  RefreshCw,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import apiInstance from "@/api/apiInstance";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useAnnouncementCategories,
  useAuthSession,
  useCreateAnnouncement,
  useDeleteAnnouncementAttachment,
  usePreviewAudience,
  useUpdateAnnouncement,
  useUploadAnnouncementAttachment,
} from "@/features/announcements/hooks/useAnnouncements";
import {
  hasAnnouncementPermission,
  type Announcement,
  type AnnouncementCreateInput,
  type AnnouncementPriority,
  type AnnouncementUpdateInput,
  type AnnouncementVisibility,
} from "@/features/announcements/types";
import {
  DEFAULT_ORG_TIMEZONE,
  formatAnnouncementDateTime,
  formatFileSize,
  orgDateTimeToUtcIso,
  utcIsoToOrgDateAndTime,
} from "@/features/announcements/utils/formatting";
import announcementsApi, { parseAnnouncementApiError } from "@/services/announcementsApi";
import { branchesApi } from "@/services/branchesApi";
import { departmentsApi } from "@/services/departmentsApi";
import { designationsApi } from "@/services/designationsApi";
import { RichTextAnnouncementEditor } from "./RichTextAnnouncementEditor";
import { SanitizedRichText, stripHtmlToPlainText } from "./SanitizedRichText";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".txt",
  ".csv",
]);

const ROLE_OPTIONS = [
  { value: "employee", label: "Employees" },
  { value: "manager", label: "Managers" },
  { value: "hr_admin", label: "HR Admins" },
  { value: "it_admin", label: "IT Admins" },
  { value: "finance_admin", label: "Finance Admins" },
  { value: "executive", label: "Leadership / Executives" },
  { value: "recruiter", label: "Recruiters" },
  { value: "intern", label: "Interns" },
];

interface DirectoryEmployeeOption {
  id: string;
  name: string;
  department?: string;
  branch?: string;
}

interface AnnouncementFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  announcement?: Announcement | null;
  initialDuplicateSource?: Announcement | null;
  permissions?: readonly string[];
  teamScoped?: boolean;
  orgTimeZone?: string;
}

function getFileExt(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx).toLowerCase() : "";
}

function parseEmployeesPayload(raw: unknown): DirectoryEmployeeOption[] {
  const root = raw as Record<string, any>;
  const data = root?.data?.data ?? root?.data ?? root;
  const list: any[] = Array.isArray(data)
    ? data
    : Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.employees)
        ? data.employees
        : [];
  return list
    .map((emp): DirectoryEmployeeOption | null => {
      const id = String(emp?.id ?? "").trim();
      const name =
        `${emp?.first_name ?? ""} ${emp?.last_name ?? ""}`.trim() ||
        String(emp?.full_name ?? emp?.name ?? emp?.company_email ?? "").trim();
      if (!id || !name) return null;
      return {
        id,
        name,
        department: emp?.department ? String(emp.department) : undefined,
        branch: emp?.branch ? String(emp.branch) : undefined,
      };
    })
    .filter((item): item is DirectoryEmployeeOption => item !== null);
}

export function AnnouncementFormDialog({
  open,
  onOpenChange,
  announcement,
  initialDuplicateSource,
  permissions = [],
  teamScoped = false,
  orgTimeZone = DEFAULT_ORG_TIMEZONE,
}: AnnouncementFormDialogProps) {
  const isEditing = Boolean(announcement?.id);
  const seedSource = announcement || initialDuplicateSource || null;
  const effectiveTz = announcement?.organization_timezone || orgTimeZone || DEFAULT_ORG_TIMEZONE;

  const canPublish = hasAnnouncementPermission(permissions, "announcements.publish");
  const canSchedule = hasAnnouncementPermission(permissions, "announcements.schedule");
  const canPin = hasAnnouncementPermission(permissions, "announcements.pin");

  const categoriesQuery = useAnnouncementCategories(false, { enabled: open });
  const createMutation = useCreateAnnouncement();
  const updateMutation = useUpdateAnnouncement();
  const uploadAttachmentMutation = useUploadAnnouncementAttachment();
  const deleteAttachmentMutation = useDeleteAnnouncementAttachment();
  const previewAudienceMutation = usePreviewAudience();

  const [activeTab, setActiveTab] = useState<"compose" | "preview">("compose");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("General");
  const [priority, setPriority] = useState<AnnouncementPriority>("MEDIUM");
  const [visibility, setVisibility] = useState<AnnouncementVisibility>("ALL_EMPLOYEES");

  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [selectedDesignations, setSelectedDesignations] = useState<string[]>([]);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);

  const [publishDate, setPublishDate] = useState("");
  const [publishTime, setPublishTime] = useState("09:00");
  const [expiryDate, setExpiryDate] = useState("");
  const [expiryTime, setExpiryTime] = useState("23:59");
  const [initialPublishDate, setInitialPublishDate] = useState("");
  const [initialPublishTime, setInitialPublishTime] = useState("09:00");
  const [initialExpiryDate, setInitialExpiryDate] = useState("");
  const [initialExpiryTime, setInitialExpiryTime] = useState("23:59");

  const [isPinned, setIsPinned] = useState(false);
  const [requireAcknowledgment, setRequireAcknowledgment] = useState(false);
  const [sendInAppNotification, setSendInAppNotification] = useState(true);
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [audiencePreviewCount, setAudiencePreviewCount] = useState<number | null>(null);
  const [empSearch, setEmpSearch] = useState("");

  // Metadata lists & explicit error states
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [designations, setDesignations] = useState<Array<{ id: string; name: string }>>([]);
  const [employees, setEmployees] = useState<DirectoryEmployeeOption[]>([]);

  const [deptLoading, setDeptLoading] = useState(false);
  const [branchLoading, setBranchLoading] = useState(false);
  const [desigLoading, setDesigLoading] = useState(false);
  const [empLoading, setEmpLoading] = useState(false);

  const [deptError, setDeptError] = useState<string | null>(null);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [desigError, setDesigError] = useState<string | null>(null);
  const [empError, setEmpError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const fetchDepartments = useCallback(async (signal?: AbortSignal) => {
    setDeptLoading(true);
    setDeptError(null);
    try {
      const res = await departmentsApi.getDepartments({ limit: 100 }, { signal });
      if (!signal?.aborted) {
        setDepartments(res.items.map((d) => ({ id: d.id, name: d.name })));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError" || (err as { name?: string })?.name === "AbortError") {
        return;
      }
      setDeptError("Unable to load departments. Please retry before targeting departments.");
    } finally {
      if (!signal?.aborted) setDeptLoading(false);
    }
  }, []);

  const fetchBranches = useCallback(async (signal?: AbortSignal) => {
    setBranchLoading(true);
    setBranchError(null);
    try {
      const res = await branchesApi.getBranches({ limit: 100 }, { signal });
      if (!signal?.aborted) {
        setBranches(res.items.map((b) => ({ id: String(b.id), name: b.name })));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError" || (err as { name?: string })?.name === "AbortError") {
        return;
      }
      setBranchError("Unable to load branches. Please retry before targeting branches.");
    } finally {
      if (!signal?.aborted) setBranchLoading(false);
    }
  }, []);

  const fetchDesignations = useCallback(async (signal?: AbortSignal) => {
    setDesigLoading(true);
    setDesigError(null);
    try {
      const res = await designationsApi.getDesignations({ limit: 100 }, { signal });
      if (!signal?.aborted) {
        setDesignations(res.items.map((d) => ({ id: String(d.id), name: d.name })));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError" || (err as { name?: string })?.name === "AbortError") {
        return;
      }
      setDesigError("Unable to load designations.");
    } finally {
      if (!signal?.aborted) setDesigLoading(false);
    }
  }, []);

  const fetchEmployees = useCallback(async (signal?: AbortSignal) => {
    setEmpLoading(true);
    setEmpError(null);
    try {
      const res = await apiInstance.get("/employees", { params: { limit: 100 }, signal });
      if (!signal?.aborted) {
        setEmployees(parseEmployeesPayload(res));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError" || (err as { name?: string })?.name === "AbortError") {
        return;
      }
      setEmpError("Unable to load organization employee directory.");
    } finally {
      if (!signal?.aborted) setEmpLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    void Promise.allSettled([
      fetchDepartments(controller.signal),
      fetchBranches(controller.signal),
      fetchDesignations(controller.signal),
      fetchEmployees(controller.signal),
    ]);
    return () => controller.abort();
  }, [open, fetchDepartments, fetchBranches, fetchDesignations, fetchEmployees]);

  useEffect(() => {
    if (!open) return;
    setActiveTab("compose");
    setFieldErrors({});
    setSubmitError(null);
    setQueuedFiles([]);
    setAudiencePreviewCount(null);

    if (seedSource) {
      setTitle(initialDuplicateSource ? `${seedSource.title} (Copy)` : seedSource.title || "");
      setSummary(seedSource.summary || "");
      setDescription(seedSource.description || "");
      setCategory(seedSource.category || "General");
      setPriority((String(seedSource.priority || "MEDIUM").toUpperCase() as AnnouncementPriority) || "MEDIUM");
      const vis = (String(seedSource.visibility || "ALL_EMPLOYEES").toUpperCase() as AnnouncementVisibility) || "ALL_EMPLOYEES";
      setVisibility(vis);

      const depts = seedSource.target_departments?.length
        ? seedSource.target_departments
        : seedSource.department
          ? [seedSource.department]
          : [];
      const brs = seedSource.target_branches?.length
        ? seedSource.target_branches
        : seedSource.branch
          ? [seedSource.branch]
          : [];
      const desigs = seedSource.target_designations?.length
        ? seedSource.target_designations
        : seedSource.target_designation
          ? [seedSource.target_designation]
          : [];
      const roles = seedSource.target_roles?.length
        ? seedSource.target_roles
        : seedSource.target_role
          ? [seedSource.target_role]
          : [];
      setSelectedDepartments(depts);
      setSelectedBranches(brs);
      setSelectedDesignations(desigs);
      setSelectedRoles(roles);
      setSelectedEmployeeIds((seedSource.target_employee_ids ?? []).map(String));

      setIsPinned(initialDuplicateSource ? false : Boolean(seedSource.is_pinned));
      setRequireAcknowledgment(Boolean(seedSource.require_acknowledgment));
      setSendInAppNotification(seedSource.send_in_app_notification ?? true);

      if (!initialDuplicateSource && seedSource.publish_at) {
        const localPub = utcIsoToOrgDateAndTime(seedSource.publish_at, effectiveTz);
        setPublishDate(localPub.date);
        setPublishTime(localPub.time || "09:00");
        setInitialPublishDate(localPub.date);
        setInitialPublishTime(localPub.time || "09:00");
      } else {
        setPublishDate("");
        setPublishTime("09:00");
        setInitialPublishDate("");
        setInitialPublishTime("09:00");
      }

      if (!initialDuplicateSource && seedSource.expires_at) {
        const localExp = utcIsoToOrgDateAndTime(seedSource.expires_at, effectiveTz);
        setExpiryDate(localExp.date);
        setExpiryTime(localExp.time || "23:59");
        setInitialExpiryDate(localExp.date);
        setInitialExpiryTime(localExp.time || "23:59");
      } else if (!initialDuplicateSource && seedSource.expiry_date) {
        setExpiryDate(seedSource.expiry_date);
        setExpiryTime("23:59");
        setInitialExpiryDate(seedSource.expiry_date);
        setInitialExpiryTime("23:59");
      } else {
        setExpiryDate("");
        setExpiryTime("23:59");
        setInitialExpiryDate("");
        setInitialExpiryTime("23:59");
      }
    } else {
      setTitle("");
      setSummary("");
      setDescription("");
      setCategory("General");
      setPriority("MEDIUM");
      setVisibility(teamScoped ? "CUSTOM" : "ALL_EMPLOYEES");
      setSelectedDepartments([]);
      setSelectedBranches([]);
      setSelectedDesignations([]);
      setSelectedRoles([]);
      setSelectedEmployeeIds([]);
      setPublishDate("");
      setPublishTime("09:00");
      setExpiryDate("");
      setExpiryTime("23:59");
      setInitialPublishDate("");
      setInitialPublishTime("09:00");
      setInitialExpiryDate("");
      setInitialExpiryTime("23:59");
      setIsPinned(false);
      setRequireAcknowledgment(false);
      setSendInAppNotification(true);
    }
  }, [open, seedSource, initialDuplicateSource, effectiveTz, teamScoped]);

  const categories = useMemo(() => {
    const list = categoriesQuery.data ?? [];
    if (list.length > 0) return list;
    return [
      { id: "default-general", name: "General" },
      { id: "default-hr", name: "HR Policy" },
      { id: "default-holiday", name: "Holiday" },
      { id: "default-payroll", name: "Payroll & Benefits" },
      { id: "default-it", name: "IT & Security" },
      { id: "default-ops", name: "Operations" },
      { id: "default-urgent", name: "Urgent Notice" },
    ];
  }, [categoriesQuery.data]);

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        (e.department && e.department.toLowerCase().includes(q)) ||
        (e.branch && e.branch.toLowerCase().includes(q)),
    );
  }, [employees, empSearch]);

  const isMetadataBlockingSubmit = Boolean(
    (deptError && (visibility === "DEPARTMENT" || (visibility === "MULTI" && selectedDepartments.length > 0))) ||
      (branchError && (visibility === "BRANCH" || (visibility === "MULTI" && selectedBranches.length > 0))),
  );

  const isSubmitting =
    createMutation.isPending ||
    updateMutation.isPending ||
    uploadAttachmentMutation.isPending;

  const toggleStringSelection = (
    list: string[],
    setter: (next: string[]) => void,
    item: string,
  ) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handleFileSelection = (files: FileList | null) => {
    if (!files) return;
    const errors: string[] = [];
    const accepted: File[] = [];
    Array.from(files).forEach((f) => {
      const ext = getFileExt(f.name);
      if (!ALLOWED_EXTENSIONS.has(ext)) {
        errors.push(`Unsupported attachment type '${f.name}'.`);
        return;
      }
      if (f.size <= 0 || f.size > MAX_FILE_BYTES) {
        errors.push(`'${f.name}' exceeds 10 MB size limit or is empty.`);
        return;
      }
      accepted.push(f);
    });
    if (errors.length > 0) {
      setFieldErrors((prev) => ({ ...prev, attachments: errors[0] }));
      toast.error(errors[0]);
    } else {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.attachments;
        return next;
      });
    }
    if (accepted.length > 0) {
      setQueuedFiles((prev) => [...prev, ...accepted]);
    }
  };

  const buildAudiencePayload = () => {
    if (visibility === "ALL_EMPLOYEES") {
      return {
        visibility,
        department: null,
        branch: null,
        target_role: null,
        target_designation: null,
        target_employee_ids: null,
        target_departments: null,
        target_branches: null,
        target_designations: null,
        target_roles: null,
      };
    }
    return {
      visibility,
      department: selectedDepartments.length === 1 ? selectedDepartments[0] : null,
      target_departments: selectedDepartments.length > 0 ? selectedDepartments : null,
      branch: selectedBranches.length === 1 ? selectedBranches[0] : null,
      target_branches: selectedBranches.length > 0 ? selectedBranches : null,
      target_designation: selectedDesignations.length === 1 ? selectedDesignations[0] : null,
      target_designations: selectedDesignations.length > 0 ? selectedDesignations : null,
      target_role: selectedRoles.length === 1 ? selectedRoles[0] : null,
      target_roles: selectedRoles.length > 0 ? selectedRoles : null,
      target_employee_ids: selectedEmployeeIds.length > 0 ? selectedEmployeeIds : null,
    };
  };

  const validateClientForm = (intent: "DRAFT" | "PUBLISHED" | "SCHEDULED" | "KEEP"): boolean => {
    const nextErrors: Record<string, string> = {};
    if (!title.trim()) {
      nextErrors.title = "Title cannot be empty or whitespace only.";
    }
    if (!stripHtmlToPlainText(description)) {
      nextErrors.description = "Description cannot be empty or whitespace only.";
    }
    if (!category.trim()) {
      nextErrors.category = "Category is required.";
    }

    if (visibility === "DEPARTMENT") {
      if (deptError) nextErrors.department = deptError;
      else if (selectedDepartments.length === 0) nextErrors.department = "Select at least one department.";
    } else if (visibility === "BRANCH") {
      if (branchError) nextErrors.branch = branchError;
      else if (selectedBranches.length === 0) nextErrors.branch = "Select at least one branch.";
    } else if (visibility === "DESIGNATION" && selectedDesignations.length === 0) {
      nextErrors.target_designation = "Select at least one designation.";
    } else if (visibility === "ROLE" && selectedRoles.length === 0) {
      nextErrors.target_role = "Select at least one role.";
    } else if (visibility === "CUSTOM" && selectedEmployeeIds.length === 0) {
      nextErrors.target_employee_ids = "Select at least one employee.";
    } else if (
      visibility === "MULTI" &&
      selectedDepartments.length === 0 &&
      selectedBranches.length === 0 &&
      selectedDesignations.length === 0 &&
      selectedRoles.length === 0 &&
      selectedEmployeeIds.length === 0
    ) {
      nextErrors.visibility = "Select at least one audience group.";
    }

    const effectiveIntent =
      intent === "KEEP" ? String(announcement?.status || "DRAFT").toUpperCase() : intent;

    const pubIso = publishDate ? orgDateTimeToUtcIso(publishDate, publishTime, effectiveTz) : null;
    const expIso = expiryDate ? orgDateTimeToUtcIso(expiryDate, expiryTime, effectiveTz) : null;

    if (effectiveIntent === "SCHEDULED") {
      if (!publishDate || !pubIso) {
        nextErrors.publish_at = "Scheduled publication date and time are required.";
      } else if (
        !isEditing ||
        publishDate !== initialPublishDate ||
        publishTime !== initialPublishTime
      ) {
        if (new Date(pubIso).getTime() <= Date.now()) {
          nextErrors.publish_at = "Scheduled publication date and time must be in the future.";
        }
      }
    }

    if (expIso) {
      const refIso = effectiveIntent === "PUBLISHED" ? new Date().toISOString() : pubIso || new Date().toISOString();
      if (new Date(expIso).getTime() <= new Date(refIso).getTime()) {
        nextErrors.expires_at = "Expiry date and time must be after publication date and time.";
      }
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setSubmitError(Object.values(nextErrors)[0]);
      return false;
    }
    setSubmitError(null);
    return true;
  };

  const handlePreviewAudience = async () => {
    try {
      const res = await previewAudienceMutation.mutateAsync(buildAudiencePayload());
      setAudiencePreviewCount(res.eligible_count);
    } catch (err) {
      const parsed = parseAnnouncementApiError(err, "Unable to calculate audience count.");
      toast.error(parsed.message);
    }
  };

  const handleSubmit = async (intent: "DRAFT" | "PUBLISHED" | "SCHEDULED" | "KEEP") => {
    if (isSubmitting || isMetadataBlockingSubmit) return;
    if (!validateClientForm(intent)) return;

    const audience = buildAudiencePayload();
    const matchedCat = (categoriesQuery.data ?? []).find(
      (c) => c.name.toLowerCase() === category.trim().toLowerCase(),
    );

    try {
      let savedAnnouncement: Announcement;

      if (isEditing && announcement) {
        const patch: AnnouncementUpdateInput = {
          title: title.trim(),
          summary: summary.trim() || null,
          description,
          category: category.trim(),
          category_id: matchedCat?.id ?? null,
          priority,
          ...audience,
          require_acknowledgment: requireAcknowledgment,
          send_in_app_notification: sendInAppNotification,
        };
        if (canPin) {
          patch.is_pinned = isPinned;
        }

        // Preserve omitted schedule fields strictly on partial edit!
        const scheduleChanged =
          publishDate !== initialPublishDate || publishTime !== initialPublishTime;
        if (scheduleChanged || intent === "SCHEDULED") {
          patch.publish_at = publishDate
            ? orgDateTimeToUtcIso(publishDate, publishTime, effectiveTz)
            : null;
        }

        const expiryChanged =
          expiryDate !== initialExpiryDate || expiryTime !== initialExpiryTime;
        if (expiryChanged) {
          patch.expires_at = expiryDate
            ? orgDateTimeToUtcIso(expiryDate, expiryTime, effectiveTz)
            : null;
        }

        if (intent !== "KEEP" && intent !== String(announcement.status).toUpperCase()) {
          patch.status = intent;
        }

        savedAnnouncement = await updateMutation.mutateAsync({
          id: announcement.id,
          data: patch,
        });
      } else {
        const targetStatus = intent === "KEEP" ? "DRAFT" : intent;
        const pubIso =
          targetStatus === "SCHEDULED" && publishDate
            ? orgDateTimeToUtcIso(publishDate, publishTime, effectiveTz)
            : null;
        const expIso = expiryDate
          ? orgDateTimeToUtcIso(expiryDate, expiryTime, effectiveTz)
          : null;

        const payload: AnnouncementCreateInput = {
          title: title.trim(),
          summary: summary.trim() || null,
          description,
          category: category.trim(),
          category_id: matchedCat?.id ?? null,
          priority,
          ...audience,
          publish_at: pubIso,
          expires_at: expIso,
          is_pinned: canPin ? isPinned : false,
          status: targetStatus,
          require_acknowledgment: requireAcknowledgment,
          send_in_app_notification: sendInAppNotification,
        };

        savedAnnouncement = await createMutation.mutateAsync(payload);
      }

      if (queuedFiles.length > 0 && savedAnnouncement?.id) {
        for (const file of queuedFiles) {
          await uploadAttachmentMutation.mutateAsync({
            annId: savedAnnouncement.id,
            file,
          });
        }
      }

      const actionLabel =
        intent === "PUBLISHED"
          ? "Announcement published successfully."
          : intent === "SCHEDULED"
            ? "Announcement scheduled successfully."
            : isEditing
              ? "Announcement updated successfully."
              : "Announcement draft saved.";
      toast.success(actionLabel);
      onOpenChange(false);
    } catch (err) {
      const parsed = parseAnnouncementApiError(
        err,
        "Could not save announcement. Please verify fields and try again.",
      );
      setFieldErrors(parsed.fieldErrors);
      setSubmitError(parsed.message);
      toast.error(parsed.message);
    }
  };

  const handleRemoveExistingAttachment = async (attId: string) => {
    if (!announcement?.id) return;
    try {
      await deleteAttachmentMutation.mutateAsync({ annId: announcement.id, attachmentId: attId });
      toast.success("Attachment removed.");
    } catch (err) {
      const parsed = parseAnnouncementApiError(err, "Failed to delete attachment.");
      toast.error(parsed.message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isSubmitting && onOpenChange(next)}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEditing
              ? "Edit Announcement"
              : initialDuplicateSource
                ? "Duplicate Announcement"
                : "Create Announcement"}
          </DialogTitle>
          <DialogDescription>
            Organization timezone: <span className="font-medium text-foreground">{effectiveTz}</span>
            {teamScoped && " • Manager team-scoped publishing enabled"}
          </DialogDescription>
        </DialogHeader>

        {submitError && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{submitError}</AlertDescription>
          </Alert>
        )}

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "compose" | "preview")}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="compose">Compose & Targeting</TabsTrigger>
            <TabsTrigger value="preview">
              <Eye className="mr-1.5 h-3.5 w-3.5" />
              Live Preview
            </TabsTrigger>
          </TabsList>

          <TabsContent value="compose" className="space-y-4 pt-3">
            <div className="space-y-1.5">
              <Label htmlFor="ann-title">Title *</Label>
              <Input
                id="ann-title"
                value={title}
                dir="auto"
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Annual Appraisal Cycle & Policy Update"
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.title)}
              />
              {fieldErrors.title && (
                <p className="text-xs text-destructive">{fieldErrors.title}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Category *</Label>
                <Select value={category} onValueChange={setCategory} disabled={isSubmitting}>
                  <SelectTrigger aria-invalid={Boolean(fieldErrors.category)}>
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.name}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldErrors.category && (
                  <p className="text-xs text-destructive">{fieldErrors.category}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Priority</Label>
                <Select
                  value={priority}
                  onValueChange={(v) => setPriority(v as AnnouncementPriority)}
                  disabled={isSubmitting}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LOW">Low</SelectItem>
                    <SelectItem value="MEDIUM">Medium</SelectItem>
                    <SelectItem value="HIGH">High</SelectItem>
                    <SelectItem value="URGENT">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ann-description">Message / Body *</Label>
              <RichTextAnnouncementEditor
                id="ann-description"
                value={description}
                onChange={setDescription}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.description)}
              />
              {fieldErrors.description && (
                <p className="text-xs text-destructive">{fieldErrors.description}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ann-summary">Short Preview Summary (Optional)</Label>
              <Input
                id="ann-summary"
                value={summary}
                dir="auto"
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Auto-generated from description if left blank"
                disabled={isSubmitting}
              />
            </div>

            {/* Audience Targeting Section */}
            <div className="rounded-lg border border-border/70 bg-muted/20 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-sm font-semibold">Audience Targeting</Label>
                <div className="flex items-center gap-2">
                  {audiencePreviewCount !== null && (
                    <Badge variant="secondary" className="text-xs">
                      <Users className="mr-1 h-3 w-3" />
                      {audiencePreviewCount} eligible
                    </Badge>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={previewAudienceMutation.isPending || isMetadataBlockingSubmit}
                    onClick={() => void handlePreviewAudience()}
                  >
                    {previewAudienceMutation.isPending ? (
                      <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                    ) : (
                      <Users className="mr-1 h-3 w-3" />
                    )}
                    Preview Recipients
                  </Button>
                </div>
              </div>

              <Select
                value={visibility}
                onValueChange={(v) => setVisibility(v as AnnouncementVisibility)}
                disabled={isSubmitting}
              >
                <SelectTrigger aria-label="Audience Scope" aria-invalid={Boolean(fieldErrors.visibility)}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {!teamScoped && <SelectItem value="ALL_EMPLOYEES">Entire Organization</SelectItem>}
                  <SelectItem value="DEPARTMENT">Specific Department(s)</SelectItem>
                  {!teamScoped && <SelectItem value="BRANCH">Specific Branch(es)</SelectItem>}
                  {!teamScoped && <SelectItem value="DESIGNATION">Specific Designation(s)</SelectItem>}
                  {!teamScoped && <SelectItem value="ROLE">Specific Role(s)</SelectItem>}
                  <SelectItem value="CUSTOM">Individual Employees</SelectItem>
                  <SelectItem value="MULTI">Multiple Audience Groups</SelectItem>
                </SelectContent>
              </Select>
              {fieldErrors.visibility && (
                <p className="text-xs text-destructive">{fieldErrors.visibility}</p>
              )}

              {(visibility === "DEPARTMENT" || visibility === "MULTI") && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Departments</Label>
                  {deptError ? (
                    <Alert variant="destructive" className="py-2">
                      <AlertDescription className="flex items-center justify-between gap-2 text-xs">
                        <span>{deptError}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 text-xs"
                          onClick={() => void fetchDepartments(abortRef.current?.signal)}
                        >
                          <RefreshCw className="mr-1 h-3 w-3" /> Retry
                        </Button>
                      </AlertDescription>
                    </Alert>
                  ) : deptLoading ? (
                    <p className="text-xs text-muted-foreground">Loading departments...</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {departments.map((d) => {
                        const selected = selectedDepartments.includes(d.name);
                        return (
                          <Button
                            key={d.id}
                            type="button"
                            size="sm"
                            variant={selected ? "default" : "outline"}
                            className="h-7 text-xs"
                            onClick={() =>
                              toggleStringSelection(selectedDepartments, setSelectedDepartments, d.name)
                            }
                          >
                            {d.name}
                          </Button>
                        );
                      })}
                    </div>
                  )}
                  {fieldErrors.department && (
                    <p className="text-xs text-destructive">{fieldErrors.department}</p>
                  )}
                </div>
              )}

              {!teamScoped && (visibility === "BRANCH" || visibility === "MULTI") && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Branches</Label>
                  {branchError ? (
                    <Alert variant="destructive" className="py-2">
                      <AlertDescription className="flex items-center justify-between gap-2 text-xs">
                        <span>{branchError}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 text-xs"
                          onClick={() => void fetchBranches(abortRef.current?.signal)}
                        >
                          <RefreshCw className="mr-1 h-3 w-3" /> Retry
                        </Button>
                      </AlertDescription>
                    </Alert>
                  ) : branchLoading ? (
                    <p className="text-xs text-muted-foreground">Loading branches...</p>
                  ) : branches.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No branches configured.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {branches.map((b) => {
                        const selected = selectedBranches.includes(b.name);
                        return (
                          <Button
                            key={b.id}
                            type="button"
                            size="sm"
                            variant={selected ? "default" : "outline"}
                            className="h-7 text-xs"
                            onClick={() =>
                              toggleStringSelection(selectedBranches, setSelectedBranches, b.name)
                            }
                          >
                            {b.name}
                          </Button>
                        );
                      })}
                    </div>
                  )}
                  {fieldErrors.branch && (
                    <p className="text-xs text-destructive">{fieldErrors.branch}</p>
                  )}
                </div>
              )}

              {!teamScoped && (visibility === "DESIGNATION" || visibility === "MULTI") && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Designations</Label>
                  {desigError ? (
                    <Alert variant="destructive" className="py-2">
                      <AlertDescription className="flex items-center justify-between gap-2 text-xs">
                        <span>{desigError}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 text-xs"
                          onClick={() => void fetchDesignations(abortRef.current?.signal)}
                        >
                          <RefreshCw className="mr-1 h-3 w-3" /> Retry
                        </Button>
                      </AlertDescription>
                    </Alert>
                  ) : desigLoading ? (
                    <p className="text-xs text-muted-foreground">Loading designations...</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {designations.map((d) => {
                        const selected = selectedDesignations.includes(d.name);
                        return (
                          <Button
                            key={d.id}
                            type="button"
                            size="sm"
                            variant={selected ? "default" : "outline"}
                            className="h-7 text-xs"
                            onClick={() =>
                              toggleStringSelection(selectedDesignations, setSelectedDesignations, d.name)
                            }
                          >
                            {d.name}
                          </Button>
                        );
                      })}
                    </div>
                  )}
                  {fieldErrors.target_designation && (
                    <p className="text-xs text-destructive">{fieldErrors.target_designation}</p>
                  )}
                </div>
              )}

              {!teamScoped && (visibility === "ROLE" || visibility === "MULTI") && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Roles</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {ROLE_OPTIONS.map((r) => {
                      const selected = selectedRoles.includes(r.value);
                      return (
                        <Button
                          key={r.value}
                          type="button"
                          size="sm"
                          variant={selected ? "default" : "outline"}
                          className="h-7 text-xs"
                          onClick={() => toggleStringSelection(selectedRoles, setSelectedRoles, r.value)}
                        >
                          {r.label}
                        </Button>
                      );
                    })}
                  </div>
                  {fieldErrors.target_role && (
                    <p className="text-xs text-destructive">{fieldErrors.target_role}</p>
                  )}
                </div>
              )}

              {(visibility === "CUSTOM" || visibility === "MULTI") && (
                <div className="space-y-2">
                  <Label className="text-xs">
                    Individual Employees ({selectedEmployeeIds.length} selected)
                  </Label>
                  {empError ? (
                    <Alert variant="destructive" className="py-2">
                      <AlertDescription className="flex items-center justify-between gap-2 text-xs">
                        <span>{empError}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 text-xs"
                          onClick={() => void fetchEmployees(abortRef.current?.signal)}
                        >
                          <RefreshCw className="mr-1 h-3 w-3" /> Retry
                        </Button>
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <>
                      <Input
                        value={empSearch}
                        onChange={(e) => setEmpSearch(e.target.value)}
                        placeholder="Search employees by name, department, or branch..."
                        className="h-8 text-xs"
                      />
                      {empLoading ? (
                        <p className="text-xs text-muted-foreground">Loading employees...</p>
                      ) : (
                        <div className="max-h-36 overflow-y-auto rounded border border-border/60 bg-background p-1.5 space-y-1">
                          {filteredEmployees.map((emp) => {
                            const checked = selectedEmployeeIds.includes(emp.id);
                            return (
                              <label
                                key={emp.id}
                                className="flex items-center justify-between gap-2 rounded px-2 py-1 text-xs hover:bg-muted/60 cursor-pointer"
                              >
                                <span className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      toggleStringSelection(
                                        selectedEmployeeIds,
                                        setSelectedEmployeeIds,
                                        emp.id,
                                      )
                                    }
                                  />
                                  <span className="font-medium">{emp.name}</span>
                                </span>
                                <span className="text-muted-foreground">
                                  {[emp.department, emp.branch].filter(Boolean).join(" • ")}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                  {fieldErrors.target_employee_ids && (
                    <p className="text-xs text-destructive">{fieldErrors.target_employee_ids}</p>
                  )}
                </div>
              )}
            </div>

            {/* Schedule & Expiry Window (Org Timezone) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-border/70 p-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  Schedule Publish Date & Time ({effectiveTz})
                </Label>
                <div className="flex gap-2">
                  <Input
                    type="date"
                    value={publishDate}
                    onChange={(e) => setPublishDate(e.target.value)}
                    disabled={isSubmitting}
                    aria-label="Schedule Publish Date"
                  />
                  <Input
                    type="time"
                    value={publishTime}
                    onChange={(e) => setPublishTime(e.target.value)}
                    disabled={isSubmitting}
                    aria-label="Schedule Publish Time"
                    className="w-32"
                  />
                </div>
                {fieldErrors.publish_at && (
                  <p className="text-xs text-destructive">{fieldErrors.publish_at}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  Expiry Date & Time ({effectiveTz}, Optional)
                </Label>
                <div className="flex gap-2">
                  <Input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    disabled={isSubmitting}
                    aria-label="Expiry Date"
                  />
                  <Input
                    type="time"
                    value={expiryTime}
                    onChange={(e) => setExpiryTime(e.target.value)}
                    disabled={isSubmitting}
                    aria-label="Expiry Time"
                    className="w-32"
                  />
                </div>
                {fieldErrors.expires_at && (
                  <p className="text-xs text-destructive">{fieldErrors.expires_at}</p>
                )}
              </div>
            </div>

            {/* Governance Switches */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {canPin && (
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
                  <Label htmlFor="sw-pin" className="text-xs cursor-pointer">Pin to Top</Label>
                  <Switch id="sw-pin" checked={isPinned} onCheckedChange={setIsPinned} disabled={isSubmitting} />
                </div>
              )}
              <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
                <Label htmlFor="sw-ack" className="text-xs cursor-pointer">Require Acknowledgment</Label>
                <Switch
                  id="sw-ack"
                  checked={requireAcknowledgment}
                  onCheckedChange={setRequireAcknowledgment}
                  disabled={isSubmitting}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
                <Label htmlFor="sw-notif" className="text-xs cursor-pointer">Send In-App Alert</Label>
                <Switch
                  id="sw-notif"
                  checked={sendInAppNotification}
                  onCheckedChange={setSendInAppNotification}
                  disabled={isSubmitting}
                />
              </div>
            </div>

            {/* Private Attachments */}
            <div className="rounded-lg border border-border/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ann-attachments" className="text-xs font-semibold flex items-center gap-1.5">
                  <Paperclip className="h-3.5 w-3.5" />
                  Attachments (Max 10 MB • PDF, Images, Office, TXT/CSV)
                </Label>
                <Input
                  id="ann-attachments"
                  type="file"
                  multiple
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv"
                  className="max-w-xs h-8 text-xs"
                  disabled={isSubmitting}
                  onChange={(e) => handleFileSelection(e.target.files)}
                />
              </div>
              {fieldErrors.attachments && (
                <p className="text-xs text-destructive">{fieldErrors.attachments}</p>
              )}

              {announcement?.attachments && announcement.attachments.length > 0 && (
                <div className="space-y-1">
                  {announcement.attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between rounded border border-border/50 bg-muted/20 px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate">
                        {att.original_filename} ({formatFileSize(att.file_size)})
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs"
                          onClick={() =>
                            void announcementsApi.downloadAttachment(
                              announcement.id,
                              att.id,
                              att.original_filename,
                            )
                          }
                        >
                          Download
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-1.5 text-destructive"
                          disabled={deleteAttachmentMutation.isPending}
                          onClick={() => void handleRemoveExistingAttachment(att.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {queuedFiles.length > 0 && (
                <div className="space-y-1">
                  {queuedFiles.map((file, idx) => (
                    <div
                      key={`${file.name}-${idx}`}
                      className="flex items-center justify-between rounded border border-dashed border-primary/40 px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate">
                        {file.name} ({formatFileSize(file.size)}) • Pending upload
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-1.5 text-destructive"
                        onClick={() =>
                          setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="preview" className="pt-3">
            <div className="rounded-lg border border-border/70 bg-card p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{category}</Badge>
                <Badge variant="secondary">{priority}</Badge>
                {isPinned && <Badge variant="secondary">Pinned</Badge>}
                {requireAcknowledgment && (
                  <Badge variant="outline" className="text-rose-600 border-rose-500/40">
                    Action Required: Acknowledgment
                  </Badge>
                )}
              </div>
              <h3 className="text-xl font-bold">{title.trim() || "Untitled Announcement"}</h3>
              <p className="text-xs text-muted-foreground">
                Target Scope: {visibility}
                {publishDate &&
                  ` • Scheduled: ${formatAnnouncementDateTime(
                    orgDateTimeToUtcIso(publishDate, publishTime, effectiveTz),
                    effectiveTz,
                  )}`}
              </p>
              <SanitizedRichText html={description || "<p>No description yet.</p>"} />
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t">
          <Button
            type="button"
            variant="ghost"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>

          {isEditing ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting || isMetadataBlockingSubmit}
                onClick={() => void handleSubmit("KEEP")}
              >
                {isSubmitting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Save Changes
              </Button>
              {canSchedule && String(announcement?.status).toUpperCase() === "DRAFT" && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isSubmitting || isMetadataBlockingSubmit || !publishDate}
                  onClick={() => void handleSubmit("SCHEDULED")}
                >
                  <CalendarClock className="mr-1.5 h-3.5 w-3.5" />
                  Schedule
                </Button>
              )}
              {canPublish && String(announcement?.status).toUpperCase() !== "PUBLISHED" && (
                <Button
                  type="button"
                  disabled={isSubmitting || isMetadataBlockingSubmit}
                  onClick={() => void handleSubmit("PUBLISHED")}
                >
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  Publish Now
                </Button>
              )}
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting || isMetadataBlockingSubmit}
                onClick={() => void handleSubmit("DRAFT")}
              >
                <FilePlus2 className="mr-1.5 h-3.5 w-3.5" />
                Save Draft
              </Button>
              {canSchedule && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isSubmitting || isMetadataBlockingSubmit || !publishDate}
                  onClick={() => void handleSubmit("SCHEDULED")}
                >
                  <CalendarClock className="mr-1.5 h-3.5 w-3.5" />
                  Schedule
                </Button>
              )}
              {canPublish && (
                <Button
                  type="button"
                  disabled={isSubmitting || isMetadataBlockingSubmit}
                  onClick={() => void handleSubmit("PUBLISHED")}
                >
                  {isSubmitting ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Publish Now
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
