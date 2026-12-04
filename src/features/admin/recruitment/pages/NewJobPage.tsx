import { useCallback, useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Loader2,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/aurix/DashboardShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { getErrorMessage } from "@/api/utils";
import { departmentsApi, type Department } from "@/services/departmentsApi";
import { recruitmentApi } from "@/services/recruitmentApi";
import { useRecruitment } from "@/features/admin/recruitment/hooks/useRecruitment";
import type {
  ApplicationFieldRequirement,
  ApplicationFormConfig,
} from "@/features/admin/recruitment/types";
import { RichTextJdEditor } from "@/features/admin/recruitment/components/RichTextJdEditor";
import { JobPublishSuccessDialog } from "@/features/admin/recruitment/components/JobPublishSuccessDialog";
import { getJobApplicationUrl, sanitizePublicUrl } from "@/lib/publicUrl";
import { downloadQrCodePng, downloadQrCodeSvg } from "@/lib/qrDownload";

const UNIVERSAL_JOB_CATEGORIES = [
  "Information Technology",
  "Engineering",
  "Human Resources",
  "Sales",
  "Marketing",
  "Finance & Accounting",
  "Operations",
  "Administration",
  "Customer Support",
  "Business Development",
  "Legal & Compliance",
  "Healthcare",
  "Education",
  "Manufacturing",
  "Retail",
  "Logistics & Delivery",
  "Security",
  "Hospitality",
  "Other / Custom Category",
] as const;

const EMPLOYMENT_TYPES = [
  { label: "Full-time", value: "FULL_TIME" },
  { label: "Part-time", value: "PART_TIME" },
  { label: "Contract", value: "CONTRACT" },
  { label: "Internship", value: "INTERN" },
  { label: "Temporary", value: "TEMPORARY" },
  { label: "Freelance", value: "FREELANCE" },
] as const;

const EXPERIENCE_LEVELS = [
  "Fresher",
  "Entry Level",
  "Mid-Level",
  "Senior",
  "Lead / Manager",
  "Executive",
] as const;

const WORK_MODES = ["On-site", "Remote", "Hybrid", "Field-based"] as const;

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "CAD", "AUD"] as const;

const FIELD_REQUIREMENT_OPTIONS: Array<{ value: ApplicationFieldRequirement; label: string }> = [
  { value: "optional", label: "Optional" },
  { value: "required", label: "Required" },
  { value: "hidden", label: "Hidden" },
];

function formatAiResponseToMarkdown(res: Record<string, unknown>, hasCompanyBenefits: boolean): string {
  if (typeof res.formatted_jd === "string" && res.formatted_jd.trim()) {
    return res.formatted_jd.trim();
  }

  const sections: string[] = [];
  const overview = [res.summary, res.about_role]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join("\n\n");
  if (overview) sections.push(`## Job Overview\n\n${overview}`);

  const toBullets = (raw: unknown) =>
    Array.isArray(raw)
      ? raw
          .map((item) => String(item).trim())
          .filter(Boolean)
          .map((item) => `- ${item}`)
          .join("\n")
      : "";

  const resp = toBullets(res.responsibilities);
  if (resp) sections.push(`## Key Responsibilities\n\n${resp}`);

  const qual = toBullets(res.qualifications);
  if (qual) sections.push(`## Qualifications & Requirements\n\n${qual}`);

  const reqSkills = toBullets(res.required_skills);
  if (reqSkills) sections.push(`## Required Skills\n\n${reqSkills}`);

  const prefSkills = toBullets(res.preferred_skills);
  if (prefSkills) sections.push(`## Preferred Skills\n\n${prefSkills}`);

  const exp = res.experience as { text?: string } | undefined;
  if (exp?.text) {
    sections.push(`## Experience Requirements\n\n- ${exp.text}`);
  }

  const empDetails = [
    res.employment_type ? `Employment Type: ${String(res.employment_type)}` : "",
    res.work_mode ? `Work Mode: ${String(res.work_mode)}` : "",
    res.location ? `Location: ${String(res.location)}` : "",
  ].filter(Boolean);
  if (empDetails.length) {
    sections.push(`## Employment Details\n\n${empDetails.map((d) => `- ${d}`).join("\n")}`);
  }

  if (hasCompanyBenefits) {
    const benefits = toBullets(res.benefits);
    if (benefits) sections.push(`## Benefits\n\n${benefits}`);
  }

  return sections.join("\n\n").trim();
}

export function NewJobPage() {
  const navigate = useNavigate();
  const { refreshAll } = useRecruitment();

  // Departments loaded from live company backend (no hardcoded Engineering default)
  const [departments, setDepartments] = useState<Department[]>([]);
  const [deptLoading, setDeptLoading] = useState(true);
  const [deptError, setDeptError] = useState<string | null>(null);
  const [customDepartment, setCustomDepartment] = useState("");

  // Basic job details (intentionally clean defaults, no arbitrary values pre-filled)
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [customCategory, setCustomCategory] = useState("");
  const [department, setDepartment] = useState("");
  const [employmentType, setEmploymentType] = useState<string>("FULL_TIME");
  const [experienceLevel, setExperienceLevel] = useState<string>("Fresher");
  const [minExperience, setMinExperience] = useState<string>("0");
  const [maxExperience, setMaxExperience] = useState<string>("");
  const [workMode, setWorkMode] = useState<string>("On-site");
  const [location, setLocation] = useState<string>("");
  const [vacancies, setVacancies] = useState<string>("1");
  const [currency, setCurrency] = useState<string>("INR");
  const [minSalary, setMinSalary] = useState<string>("");
  const [maxSalary, setMaxSalary] = useState<string>("");
  const [salaryVisible, setSalaryVisible] = useState<boolean>(false);
  const [applicationDeadline, setApplicationDeadline] = useState<string>("");

  // Optional skills
  const [skillInput, setSkillInput] = useState("");
  const [skills, setSkills] = useState<string[]>([]);

  // Optional company-provided benefits (AI will never invent these)
  const [companyBenefitsText, setCompanyBenefitsText] = useState("");

  // Job Description state
  const [jobDescription, setJobDescription] = useState("");
  const [jdSyncToken, setJdSyncToken] = useState(0);
  const [hasGeneratedJd, setHasGeneratedJd] = useState(false);
  const [isGeneratingJd, setIsGeneratingJd] = useState(false);

  // Employee Referral Settings
  const [referralEnabled, setReferralEnabled] = useState(false);
  const [referralBonusAmount, setReferralBonusAmount] = useState("");
  const [referralDeadline, setReferralDeadline] = useState("");
  const [referralEligibility, setReferralEligibility] = useState("");
  const [referralInstructions, setReferralInstructions] = useState("");

  // Configurable optional/required fields for Public Job Application Form
  const [formConfig, setFormConfig] = useState<ApplicationFormConfig>({
    skills: "optional",
    linkedin: "optional",
    cover_letter: "optional",
    current_location: "required",
  });

  // UI state & modals
  const [enableQrSharing, setEnableQrSharing] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<"DRAFT" | "PUBLISHED" | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showPublishDialog, setShowPublishDialog] = useState(false);
  const [publishedResult, setPublishedResult] = useState<{
    id: string;
    title: string;
    publicUrl?: string | null;
    uniqueKey?: string | null;
  } | null>(null);

  const todayIso = useMemo(() => new Date().toISOString().split("T")[0], []);

  const loadDepartments = useCallback(async () => {
    setDeptLoading(true);
    setDeptError(null);
    try {
      const res = await departmentsApi.getDepartments({ limit: 100 });
      setDepartments(Array.isArray(res?.items) ? res.items : []);
    } catch (err) {
      setDeptError(getErrorMessage(err, "Unable to fetch company departments."));
      setDepartments([]);
    } finally {
      setDeptLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDepartments();
  }, [loadDepartments]);

  const resolvedCategory =
    category === "Other / Custom Category" ? customCategory.trim() : category.trim();
  const resolvedDepartment =
    departments.length > 0 ? department.trim() : customDepartment.trim() || department.trim();

  const handleExperienceLevelChange = (nextLevel: string) => {
    setExperienceLevel(nextLevel);
    if (nextLevel === "Fresher") {
      setMinExperience("0");
      setMaxExperience("0");
    }
  };

  const addSkill = (raw: string) => {
    const tokens = raw
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    if (!tokens.length) return;
    setSkills((prev) => {
      const next = [...prev];
      for (const token of tokens) {
        if (!next.some((s) => s.toLowerCase() === token.toLowerCase())) {
          next.push(token);
        }
      }
      return next;
    });
    setSkillInput("");
  };

  const removeSkill = (target: string) => {
    setSkills((prev) => prev.filter((s) => s !== target));
  };

  const parsedBenefits = useMemo(
    () =>
      companyBenefitsText
        .split(/\r?\n|,/)
        .map((b) => b.trim())
        .filter(Boolean),
    [companyBenefitsText],
  );

  const handleGenerateJd = async () => {
    if (!title.trim()) {
      setValidationError("Please enter a Job Title before generating the job description.");
      toast.error("Job Title is required to generate a JD.");
      return;
    }

    setValidationError(null);
    setIsGeneratingJd(true);
    try {
      const expMinVal = Number(minExperience || 0);
      const expMaxVal = maxExperience.trim() ? Number(maxExperience) : undefined;
      if (expMaxVal !== undefined && !Number.isNaN(expMaxVal) && expMaxVal < expMinVal) {
        setValidationError("Maximum experience cannot be less than minimum experience.");
        return;
      }

      const payload: Record<string, unknown> = {
        job_title: title.trim(),
        category: resolvedCategory || undefined,
        department: resolvedDepartment || undefined,
        employment_type:
          EMPLOYMENT_TYPES.find((t) => t.value === employmentType)?.label ?? "Full-time",
        experience_level: experienceLevel,
        experience_min: Number.isNaN(expMinVal) ? 0 : expMinVal,
        experience_max: expMaxVal !== undefined && !Number.isNaN(expMaxVal) ? expMaxVal : undefined,
        work_mode: workMode,
        location: location.trim() || workMode,
        currency,
        salary_min: minSalary.trim() ? Number(minSalary) : undefined,
        salary_max: maxSalary.trim() ? Number(maxSalary) : undefined,
        skills,
        company_benefits: parsedBenefits.length > 0 ? parsedBenefits : undefined,
      };

      const raw = (await recruitmentApi.generateJobDescription(payload)) as Record<string, unknown>;
      const markdown = formatAiResponseToMarkdown(raw, parsedBenefits.length > 0);
      if (!markdown) {
        toast.error("AI service returned an empty description. Please try again.");
        return;
      }
      setJobDescription(markdown);
      setJdSyncToken((n) => n + 1);
      setHasGeneratedJd(true);
      toast.success(hasGeneratedJd ? "Job description regenerated" : "Job description generated");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to generate job description."));
    } finally {
      setIsGeneratingJd(false);
    }
  };

  const validateForm = (): string | null => {
    if (!title.trim()) return "Job Title is required.";
    if (!resolvedCategory) return "Please select a Job Category.";
    if (!resolvedDepartment) return "Please select or enter a Department.";
    if (!location.trim()) return "Job Location is required.";

    const openCount = Number(vacancies);
    if (!vacancies.trim() || Number.isNaN(openCount) || openCount < 1) {
      return "Number of Openings must be at least 1.";
    }

    const expMin = Number(minExperience || 0);
    const expMax = maxExperience.trim() ? Number(maxExperience) : null;
    if (Number.isNaN(expMin) || expMin < 0) {
      return "Minimum experience must be 0 or greater.";
    }
    if (expMax !== null && (Number.isNaN(expMax) || expMax < expMin)) {
      return "Maximum experience cannot be less than minimum experience.";
    }

    const minSal = minSalary.trim() ? Number(minSalary) : null;
    const maxSal = maxSalary.trim() ? Number(maxSalary) : null;
    if (minSal !== null && (Number.isNaN(minSal) || minSal < 0)) {
      return "Minimum salary must be 0 or greater.";
    }
    if (maxSal !== null && minSal !== null && maxSal < minSal) {
      return "Maximum salary cannot be less than minimum salary.";
    }

    if (applicationDeadline && applicationDeadline < todayIso) {
      return "Application deadline cannot be in the past.";
    }

    if (!jobDescription.trim()) {
      return "Please enter a Job Description or click Generate JD with AI.";
    }

    if (referralEnabled) {
      if (referralBonusAmount.trim() && Number(referralBonusAmount) < 0) {
        return "Referral bonus amount cannot be negative.";
      }
      if (referralDeadline && referralDeadline < todayIso) {
        return "Referral deadline cannot be in the past.";
      }
    }

    return null;
  };

  const handleSubmitJob = async (targetStatus: "DRAFT" | "PUBLISHED") => {
    if (isSubmitting) return;
    const errMsg = validateForm();
    if (errMsg) {
      setValidationError(errMsg);
      toast.error(errMsg);
      return;
    }

    setValidationError(null);
    setIsSubmitting(targetStatus);

    try {
      const expMin = Math.max(0, Math.round(Number(minExperience || 0)));
      const expMax = maxExperience.trim()
        ? Math.max(expMin, Math.round(Number(maxExperience)))
        : null;
      const expSummary =
        experienceLevel === "Fresher" && expMin === 0 && (!expMax || expMax === 0)
          ? "Fresher (0 years)"
          : expMax !== null
            ? `${expMin} - ${expMax} years`
            : `${expMin}+ years`;

      const payload: Record<string, unknown> = {
        title: title.trim(),
        category: resolvedCategory,
        department: resolvedDepartment,
        designation: title.trim(),
        employment_type: employmentType,
        work_mode: workMode,
        currency,
        experience_level: experienceLevel,
        experience_required: expSummary,
        min_experience: expMin,
        max_experience: expMax,
        min_salary: minSalary.trim() ? Number(minSalary) : null,
        max_salary: maxSalary.trim() ? Number(maxSalary) : null,
        salary_visible: salaryVisible,
        location: location.trim(),
        vacancies: Math.max(1, Math.round(Number(vacancies || 1))),
        application_deadline: applicationDeadline || null,
        job_description: jobDescription.trim(),
        benefits: parsedBenefits.length > 0 ? parsedBenefits.join("\n") : null,
        skills,
        referral_enabled: referralEnabled,
        referral_bonus_amount:
          referralEnabled && referralBonusAmount.trim() ? Number(referralBonusAmount) : null,
        referral_deadline: referralEnabled && referralDeadline ? referralDeadline : null,
        referral_eligibility:
          referralEnabled && referralEligibility.trim() ? referralEligibility.trim() : null,
        referral_instructions:
          referralEnabled && referralInstructions.trim() ? referralInstructions.trim() : null,
        application_form_config: formConfig,
        status: targetStatus,
      };

      const created = (await recruitmentApi.createJob(payload)) as Record<string, unknown>;
      refreshAll();

      if (targetStatus === "DRAFT") {
        toast.success("Job requisition saved as draft.");
        void navigate({ to: "/dashboard/recruitment/jobs" });
        return;
      }

      const jobId = String(created?.id ?? "");
      if (!jobId) {
        toast.success("Job published successfully.");
        void navigate({ to: "/dashboard/recruitment/jobs" });
        return;
      }

      toast.success("Job published successfully!");
      const resultObj = {
        id: jobId,
        title: String(created?.title ?? title.trim()),
        publicUrl: typeof created?.public_url === "string" ? created.public_url : null,
        uniqueKey: typeof created?.unique_key === "string" ? created.unique_key : null,
      };
      setPublishedResult(resultObj);
      setShowPublishDialog(enableQrSharing);
    } catch (err) {
      const msg = getErrorMessage(err, "Failed to save job requisition.");
      setValidationError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(null);
    }
  };

  return (
    <div className="w-full space-y-6 pb-12">
      {/* Breadcrumb bar */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link to="/dashboard/recruitment" className="hover:text-foreground transition-colors">
          Recruitment
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link to="/dashboard/recruitment/jobs" className="hover:text-foreground transition-colors">
          Jobs
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="font-medium text-foreground">New Position</span>
      </nav>

      <PageHeader
        title="Create New Job Requisition"
        description="Publish a clear, structured opening across any role or department with optional employee referrals."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link to="/dashboard/recruitment/jobs">
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back to Jobs
            </Link>
          </Button>
        }
      />

      {/* Centered Single-Column Form */}
      <div className="mx-auto w-full max-w-3xl space-y-6">
        {validationError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {/* 1. Basic Job Details */}
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-foreground">Job Details</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Core details for technical, operational, sales, finance, HR, or general positions.
            </p>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="job-title">Job Title *</Label>
              <Input
                id="job-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Accountant, Sales Executive, Software Engineer, Delivery Executive"
                maxLength={150}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="job-category">Job Category *</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger id="job-category" aria-label="Job Category">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {UNIVERSAL_JOB_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="job-department">Department *</Label>
                  {deptError && (
                    <button
                      type="button"
                      onClick={() => void loadDepartments()}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry
                    </button>
                  )}
                </div>

                {deptLoading ? (
                  <div className="flex h-9 items-center gap-2 rounded-md border border-input bg-muted/40 px-3 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Loading departments...
                  </div>
                ) : departments.length > 0 ? (
                  <Select value={department} onValueChange={setDepartment}>
                    <SelectTrigger id="job-department" aria-label="Department">
                      <SelectValue placeholder="Select company department" />
                    </SelectTrigger>
                    <SelectContent>
                      {departments.map((d) => {
                        const deptName = d.name || d.department_name || "";
                        return (
                          <SelectItem key={d.id || deptName} value={deptName}>
                            {deptName}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="job-department"
                    value={customDepartment}
                    onChange={(e) => setCustomDepartment(e.target.value)}
                    placeholder={
                      deptError
                        ? "Failed to load departments — enter department name"
                        : "Enter department name"
                    }
                  />
                )}
              </div>
            </div>

            {category === "Other / Custom Category" && (
              <div className="space-y-1.5">
                <Label htmlFor="custom-category">Custom Category *</Label>
                <Input
                  id="custom-category"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="Enter custom category name"
                  maxLength={100}
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="employment-type">Employment Type *</Label>
                <Select value={employmentType} onValueChange={setEmploymentType}>
                  <SelectTrigger id="employment-type" aria-label="Employment Type">
                    <SelectValue placeholder="Select employment type" />
                  </SelectTrigger>
                  <SelectContent>
                    {EMPLOYMENT_TYPES.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="experience-level">Experience Level *</Label>
                <Select value={experienceLevel} onValueChange={handleExperienceLevelChange}>
                  <SelectTrigger id="experience-level" aria-label="Experience Level">
                    <SelectValue placeholder="Select experience level" />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPERIENCE_LEVELS.map((lvl) => (
                      <SelectItem key={lvl} value={lvl}>
                        {lvl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {experienceLevel !== "Fresher" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="min-experience">Minimum Experience (Years)</Label>
                  <Input
                    id="min-experience"
                    type="number"
                    min={0}
                    max={50}
                    value={minExperience}
                    onChange={(e) => setMinExperience(e.target.value)}
                    placeholder="0"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="max-experience">Maximum Experience (Years, Optional)</Label>
                  <Input
                    id="max-experience"
                    type="number"
                    min={0}
                    max={50}
                    value={maxExperience}
                    onChange={(e) => setMaxExperience(e.target.value)}
                    placeholder="Optional"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="work-mode">Work Mode *</Label>
                <Select value={workMode} onValueChange={setWorkMode}>
                  <SelectTrigger id="work-mode" aria-label="Work Mode">
                    <SelectValue placeholder="Select work mode" />
                  </SelectTrigger>
                  <SelectContent>
                    {WORK_MODES.map((mode) => (
                      <SelectItem key={mode} value={mode}>
                        {mode}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="job-location">Job Location *</Label>
                <Input
                  id="job-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Mumbai, Bengaluru, New York, or Pan-India"
                  maxLength={100}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="openings-count">Number of Openings *</Label>
                <Input
                  id="openings-count"
                  type="number"
                  min={1}
                  max={999}
                  value={vacancies}
                  onChange={(e) => setVacancies(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="application-deadline">Application Deadline (Optional)</Label>
                <Input
                  id="application-deadline"
                  type="date"
                  min={todayIso}
                  value={applicationDeadline}
                  onChange={(e) => setApplicationDeadline(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="salary-currency">Currency</Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger id="salary-currency" aria-label="Currency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="min-salary">Minimum Salary (Optional)</Label>
                <Input
                  id="min-salary"
                  type="number"
                  min={0}
                  value={minSalary}
                  onChange={(e) => setMinSalary(e.target.value)}
                  placeholder="Optional"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="max-salary">Maximum Salary (Optional)</Label>
                <Input
                  id="max-salary"
                  type="number"
                  min={0}
                  value={maxSalary}
                  onChange={(e) => setMaxSalary(e.target.value)}
                  placeholder="Optional"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border/80 bg-muted/20 px-4 py-3">
              <div>
                <div className="text-sm font-medium text-foreground">
                  Show salary range on public application page
                </div>
                <div className="text-xs text-muted-foreground">
                  Leave off to keep compensation confidential until screening or offer stage.
                </div>
              </div>
              <Switch
                id="salary-visible"
                aria-label="Show salary range publicly"
                checked={salaryVisible}
                onCheckedChange={setSalaryVisible}
              />
            </div>

            {/* Required Skills (Optional) */}
            <div className="space-y-2">
              <Label htmlFor="skills-input">Required Skills (Optional)</Label>
              <div className="flex gap-2">
                <Input
                  id="skills-input"
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addSkill(skillInput);
                    }
                  }}
                  placeholder="Add a skill (e.g. Financial Reporting, Negotiation, Excel, or Python)"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => addSkill(skillInput)}
                  disabled={!skillInput.trim()}
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Add
                </Button>
              </div>
              {skills.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {skills.map((skill) => (
                    <Badge
                      key={skill}
                      variant="secondary"
                      className="flex items-center gap-1 pr-1.5 py-1 text-xs"
                    >
                      <span>{skill}</span>
                      <button
                        type="button"
                        onClick={() => removeSkill(skill)}
                        className="rounded-full p-0.5 hover:bg-muted text-muted-foreground hover:text-foreground"
                        aria-label={`Remove ${skill}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            {/* Company-Provided Benefits (Optional) */}
            <div className="space-y-1.5">
              <Label htmlFor="company-benefits">Company Benefits (Optional)</Label>
              <Textarea
                id="company-benefits"
                rows={2}
                value={companyBenefitsText}
                onChange={(e) => setCompanyBenefitsText(e.target.value)}
                placeholder="Only list benefits your organization genuinely offers (comma or newline separated)"
              />
              <p className="text-[11px] text-muted-foreground">
                Included only if entered — AI will not invent benefits, policies, or certifications.
              </p>
            </div>
          </div>
        </section>

        {/* 2. Job Description (AI Generator + Rich-Text Editor) */}
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">Job Description *</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Generate a tailored description from your role details or write and edit manually.
              </p>
            </div>
            <Button
              type="button"
              variant={hasGeneratedJd ? "outline" : "default"}
              size="sm"
              onClick={() => void handleGenerateJd()}
              disabled={isGeneratingJd || !title.trim()}
            >
              {isGeneratingJd ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                  {hasGeneratedJd ? "Regenerate JD" : "Generate JD with AI"}
                </>
              )}
            </Button>
          </div>

          <RichTextJdEditor
            value={jobDescription}
            onChange={setJobDescription}
            syncToken={jdSyncToken}
            disabled={isSubmitting !== null}
            placeholder="Write the job overview, key responsibilities, qualifications, and employment details, or click 'Generate JD with AI'."
          />
        </section>

        {/* 3. Employee Referral Program */}
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-foreground">Employee Referral</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Show this job on the Employee Referral Portal so colleagues can refer candidates.
              </p>
            </div>
            <Switch
              id="referral-enabled"
              aria-label="Enable Employee Referral"
              checked={referralEnabled}
              onCheckedChange={setReferralEnabled}
            />
          </div>

          {referralEnabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-border pt-4">
              <div className="space-y-1.5">
                <Label htmlFor="referral-bonus">Referral Bonus Amount ({currency}, Optional)</Label>
                <Input
                  id="referral-bonus"
                  type="number"
                  min={0}
                  value={referralBonusAmount}
                  onChange={(e) => setReferralBonusAmount(e.target.value)}
                  placeholder="Optional"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="referral-deadline">Referral Deadline (Optional)</Label>
                <Input
                  id="referral-deadline"
                  type="date"
                  min={todayIso}
                  value={referralDeadline}
                  onChange={(e) => setReferralDeadline(e.target.value)}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="referral-eligibility">Referral Eligibility (Optional)</Label>
                <Input
                  id="referral-eligibility"
                  value={referralEligibility}
                  onChange={(e) => setReferralEligibility(e.target.value)}
                  placeholder="e.g. All confirmed full-time employees except Hiring Managers"
                  maxLength={250}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="referral-instructions">Referral Instructions (Optional)</Label>
                <Textarea
                  id="referral-instructions"
                  rows={2}
                  value={referralInstructions}
                  onChange={(e) => setReferralInstructions(e.target.value)}
                  placeholder="Optional guidelines for referring employees..."
                />
              </div>
            </div>
          )}
        </section>

        {/* 4. Public Application Form Fields */}
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Public Application Form Fields
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Core contact details, current location, total experience, resume upload, and privacy
              consent are collected on every application. Configure optional fields below.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="cfg-skills">Relevant Skills</Label>
              <Select
                value={formConfig.skills || "optional"}
                onValueChange={(v) =>
                  setFormConfig((prev) => ({ ...prev, skills: v as ApplicationFieldRequirement }))
                }
              >
                <SelectTrigger id="cfg-skills" aria-label="Configure Relevant Skills field">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FIELD_REQUIREMENT_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cfg-linkedin">LinkedIn Profile</Label>
              <Select
                value={formConfig.linkedin || "optional"}
                onValueChange={(v) =>
                  setFormConfig((prev) => ({ ...prev, linkedin: v as ApplicationFieldRequirement }))
                }
              >
                <SelectTrigger id="cfg-linkedin" aria-label="Configure LinkedIn Profile field">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FIELD_REQUIREMENT_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cfg-cover">Cover Letter</Label>
              <Select
                value={formConfig.cover_letter || "optional"}
                onValueChange={(v) =>
                  setFormConfig((prev) => ({
                    ...prev,
                    cover_letter: v as ApplicationFieldRequirement,
                  }))
                }
              >
                <SelectTrigger id="cfg-cover" aria-label="Configure Cover Letter field">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FIELD_REQUIREMENT_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>

        {/* 5. Public Application Link & QR Code */}
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <QrCode className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Public Application Link & QR Code
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Automatically generate a shareable public link and scannable PNG/SVG QR code when
                  you publish this position.
                </p>
              </div>
            </div>
            <Switch
              id="enable-qr-sharing"
              aria-label="Generate Public Application Link and QR Code on Publish"
              checked={enableQrSharing}
              onCheckedChange={setEnableQrSharing}
            />
          </div>

          {enableQrSharing && (
            <div className="rounded-xl border border-border/80 bg-muted/20 p-4 text-xs text-muted-foreground space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-foreground">
                  Ready on Publish: Scannable QR Code + Direct Apply Link
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="secondary" className="text-[11px] font-normal">PNG Download</Badge>
                  <Badge variant="secondary" className="text-[11px] font-normal">SVG Download</Badge>
                  <Badge variant="secondary" className="text-[11px] font-normal">Social & WhatsApp Share</Badge>
                </div>
              </div>
              <div className="font-mono text-[11px] text-muted-foreground truncate">
                {publishedResult
                  ? publishedResult.publicUrl
                    ? sanitizePublicUrl(publishedResult.publicUrl)
                    : getJobApplicationUrl(publishedResult.uniqueKey || publishedResult.id)
                  : "https://www.ofc360.com/jobs/apply/<generated-job-key>"}
              </div>
              {publishedResult && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-border/60">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowPublishDialog(true)}
                  >
                    <QrCode className="mr-1.5 h-3.5 w-3.5" />
                    Open QR Code & Share
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const url = publishedResult.publicUrl
                        ? sanitizePublicUrl(publishedResult.publicUrl)
                        : getJobApplicationUrl(publishedResult.uniqueKey || publishedResult.id);
                      void downloadQrCodePng(url, `qr-${publishedResult.title}`);
                      toast.success("Downloaded QR code as PNG");
                    }}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    PNG
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const url = publishedResult.publicUrl
                        ? sanitizePublicUrl(publishedResult.publicUrl)
                        : getJobApplicationUrl(publishedResult.uniqueKey || publishedResult.id);
                      void downloadQrCodeSvg(url, `qr-${publishedResult.title}`);
                      toast.success("Downloaded QR code as SVG");
                    }}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    SVG
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const url = publishedResult.publicUrl
                        ? sanitizePublicUrl(publishedResult.publicUrl)
                        : getJobApplicationUrl(publishedResult.uniqueKey || publishedResult.id);
                      if (navigator.clipboard) {
                        void navigator.clipboard.writeText(url);
                        toast.success("Public application link copied!");
                      }
                    }}
                  >
                    <Copy className="mr-1.5 h-3.5 w-3.5" />
                    Copy Link
                  </Button>
                  <Button type="button" variant="ghost" size="sm" asChild>
                    <a
                      href={
                        publishedResult.publicUrl
                          ? sanitizePublicUrl(publishedResult.publicUrl)
                          : getJobApplicationUrl(publishedResult.uniqueKey || publishedResult.id)
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                      View Form
                    </a>
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Bottom Action Bar (In-flow, responsive, zero overlap) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4">
          <Button type="button" variant="ghost" asChild disabled={isSubmitting !== null}>
            <Link to="/dashboard/recruitment/jobs">Cancel</Link>
          </Button>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowPreviewModal(true)}
              disabled={isSubmitting !== null}
            >
              <Eye className="mr-1.5 h-4 w-4" />
              Preview Job
            </Button>

            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleSubmitJob("DRAFT")}
              disabled={isSubmitting !== null}
            >
              {isSubmitting === "DRAFT" ? (
                <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  Saving Draft...
                </>
              ) : (
                "Save Draft"
              )}
            </Button>

            <Button
              type="button"
              onClick={() => void handleSubmitJob("PUBLISHED")}
              disabled={isSubmitting !== null}
            >
              {isSubmitting === "PUBLISHED" ? (
                <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  Publishing...
                </>
              ) : (
                <>
                  <Send className="mr-1.5 h-4 w-4" />
                  Publish Job
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Candidate Preview Modal */}
      <Dialog open={showPreviewModal} onOpenChange={setShowPreviewModal}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 text-foreground">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold">
              {title.trim() || "Untitled Position"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Preview of how candidates will view this requisition on the public application page.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="flex flex-wrap gap-2 text-xs">
              {resolvedCategory && <Badge variant="secondary">{resolvedCategory}</Badge>}
              {resolvedDepartment && <Badge variant="outline">{resolvedDepartment}</Badge>}
              <Badge variant="outline">{workMode}</Badge>
              {location.trim() && <Badge variant="outline">{location.trim()}</Badge>}
              <Badge variant="outline">
                {EMPLOYMENT_TYPES.find((t) => t.value === employmentType)?.label ?? "Full-time"}
              </Badge>
              <Badge variant="outline">{experienceLevel}</Badge>
              {salaryVisible && (minSalary.trim() || maxSalary.trim()) && (
                <Badge variant="secondary">
                  {currency} {minSalary || "—"} – {maxSalary || "—"}
                </Badge>
              )}
            </div>

            {skills.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {skills.map((skill) => (
                  <Badge key={skill} variant="secondary" className="text-xs font-normal">
                    {skill}
                  </Badge>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-border bg-muted/20 p-4 prose prose-sm dark:prose-invert max-w-none [&_h2]:text-base [&_h2]:font-semibold [&_h2]:mt-4 [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-5">
              {jobDescription.trim() ? (
                <ReactMarkdown>{jobDescription}</ReactMarkdown>
              ) : (
                <p className="text-sm text-muted-foreground">No job description drafted yet.</p>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Publishing Success + QR + Sharing Dialog */}
      {publishedResult && (
        <JobPublishSuccessDialog
          open={showPublishDialog}
          onOpenChange={setShowPublishDialog}
          jobId={publishedResult.id}
          jobTitle={publishedResult.title}
          publicUrl={publishedResult.publicUrl}
          uniqueKey={publishedResult.uniqueKey}
          onDone={() => {
            setShowPublishDialog(false);
            void navigate({ to: "/dashboard/recruitment/jobs" });
          }}
        />
      )}
    </div>
  );
}

export default NewJobPage;
