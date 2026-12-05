import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import ReactMarkdown from "react-markdown";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Gift,
  Globe,
  Loader2,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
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
import type { ApplicationFormConfig } from "@/features/admin/recruitment/types";
import { RichTextJdEditor } from "@/features/admin/recruitment/components/RichTextJdEditor";
import { JobPublishSuccessDialog } from "@/features/admin/recruitment/components/JobPublishSuccessDialog";
import { getJobApplicationUrl, getPublicAppUrl, sanitizePublicUrl } from "@/lib/publicUrl";
import {
  downloadQrCodePng,
  downloadQrCodeSvg,
  generateClientQrAssets,
} from "@/lib/qrDownload";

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

const SKILL_PHRASES: Record<string, string> = {
  "java script": "JavaScript", javascript: "JavaScript", typescript: "TypeScript",
  react: "React.js", "next js": "Next.js", next: "Next.js", css: "CSS",
  "tilwind css": "Tailwind CSS", "tailwind css": "Tailwind CSS",
  "machine learning": "Machine Learning", "rest api": "REST API",
  "project management": "Project Management",
};

function suggestSkillSplit(raw: string): string[] | null {
  const words = raw.toLowerCase().trim().split(/\s+/);
  if (words.length < 2 || SKILL_PHRASES[words.join(" ")]) return null;
  const phrases = Object.keys(SKILL_PHRASES).sort((a, b) => b.split(" ").length - a.split(" ").length);
  const result: string[] = [];
  for (let i = 0; i < words.length;) {
    const phrase = phrases.find((candidate) => words.slice(i, i + candidate.split(" ").length).join(" ") === candidate);
    if (!phrase) return null;
    result.push(SKILL_PHRASES[phrase]);
    i += phrase.split(" ").length;
  }
  return result.length > 1 ? result : null;
}

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "CAD", "AUD"] as const;

const JD_GENERATION_STYLES = [
  "Professional",
  "Concise",
  "Detailed",
  "Technical",
  "Fresher-friendly",
  "Senior-level",
] as const;

const DEFAULT_APPLICATION_FORM_CONFIG: ApplicationFormConfig = {
  skills: "optional",
  linkedin: "optional",
  cover_letter: "optional",
  current_location: "required",
};

interface NormalizationChangeItem {
  field: string;
  original: string;
  normalized: string;
  reason?: string;
}

interface SuggestedCorrectionItem {
  field: string;
  original: string;
  suggestions: string[];
  reason?: string;
}

function appendSkillToMarkdown(currentMarkdown: string, skill: string): string {
  const clean = skill.trim();
  if (!clean) return currentMarkdown;
  const headingRe = /^(##\s+Required Skills\s*\n+)/im;
  if (headingRe.test(currentMarkdown)) {
    return currentMarkdown.replace(headingRe, (m) => `${m}- ${clean}\n`);
  }
  return `${currentMarkdown.trim()}\n\n## Required Skills\n\n- ${clean}\n`.trim();
}

function buildRecruiterManualTemplate(params: {
  title: string;
  department: string;
  employmentTypeLabel: string;
  workMode: string;
  location: string;
  experienceSummary: string;
  skills: string[];
  benefits: string[];
}): string {
  const lines: string[] = [
    `# ${params.title || "Job Title"}`,
    `## Job Overview\n\nWe are hiring for a ${params.title || "[Job Title]"} (${params.employmentTypeLabel}, ${params.workMode}) in ${params.department || "[Department]"} at ${params.location || "[Location]"}.`,
    `## Key Responsibilities\n\n- [Add key responsibility 1]\n- [Add key responsibility 2]\n- [Add key responsibility 3]`,
    `## Qualifications & Requirements\n\n- Experience: ${params.experienceSummary}\n- [Add domain qualification or education requirement]`,
  ];
  if (params.skills.length > 0) {
    lines.push(`## Required Skills\n\n${params.skills.map((s) => `- ${s}`).join("\n")}`);
  }
  lines.push(
    `## Employment Details\n\n- Employment Type: ${params.employmentTypeLabel}\n- Work Mode: ${params.workMode}\n- Location: ${params.location || "[Location]"}`,
  );
  if (params.benefits.length > 0) {
    lines.push(`## Benefits\n\n${params.benefits.map((b) => `- ${b}`).join("\n")}`);
  }
  return lines.join("\n\n").trim();
}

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
  const [pendingSkillSplit, setPendingSkillSplit] = useState<string[] | null>(null);
  const [skills, setSkills] = useState<string[]>([]);

  // Optional company-provided benefits (AI will never invent these)
  const [companyBenefitsText, setCompanyBenefitsText] = useState("");

  // Job Description state
  const [jobDescription, setJobDescription] = useState("");
  const [jdSyncToken, setJdSyncToken] = useState(0);
  const [hasGeneratedJd, setHasGeneratedJd] = useState(false);
  const [isGeneratingJd, setIsGeneratingJd] = useState(false);
  const [jdGenerationStatus, setJdGenerationStatus] = useState<string | null>(null);
  const jdRequestController = useRef<AbortController | null>(null);
  const jdRequestInFlight = useRef(false);
  const [isRefiningJd, setIsRefiningJd] = useState(false);
  const [jdStyle, setJdStyle] = useState<string>("Professional");
  const [jdAiError, setJdAiError] = useState<string | null>(null);
  const [recommendedSkills, setRecommendedSkills] = useState<string[]>([]);
  const [normalizationChanges, setNormalizationChanges] = useState<NormalizationChangeItem[]>([]);
  const [validationWarnings, setValidationWarnings] = useState<string[]>([]);
  const [suggestedCorrections, setSuggestedCorrections] = useState<SuggestedCorrectionItem[]>([]);

  // Distribution & Sharing Options (Public URL, Referral, QR Code)
  const [enablePublicUrl, setEnablePublicUrl] = useState(true);
  const [referralEnabled, setReferralEnabled] = useState(true);
  const [showReferralOptions, setShowReferralOptions] = useState(false);
  const [referralBonusAmount, setReferralBonusAmount] = useState("");
  const [referralDeadline, setReferralDeadline] = useState("");
  const [referralEligibility, setReferralEligibility] = useState("");
  const [referralInstructions, setReferralInstructions] = useState("");
  const [enableQrSharing, setEnableQrSharing] = useState(true);

  // UI state & modals
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<"DRAFT" | "PUBLISHED" | null>(null);
  const [isGeneratingAssets, setIsGeneratingAssets] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showPublishDialog, setShowPublishDialog] = useState(false);
  const [copiedAsset, setCopiedAsset] = useState<"public" | "referral" | null>(null);
  const [publishedResult, setPublishedResult] = useState<{
    id: string;
    title: string;
    publicUrl?: string | null;
    uniqueKey?: string | null;
    referralUrl?: string | null;
    referralCode?: string | null;
    qrDataUrl?: string | null;
    qrSvg?: string | null;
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

  const applySkills = (tokens: string[]) => {
    setSkills((prev) => {
      const next = [...prev];
      for (const token of tokens) {
        if (!next.some((s) => s.toLowerCase() === token.toLowerCase())) next.push(token);
      }
      return next;
    });
    setSkillInput("");
    setPendingSkillSplit(null);
  };

  const addSkill = (raw: string) => {
    const tokens = raw.split(/[,;\r\n]+/).map((t) => t.trim()).filter(Boolean);
    if (!tokens.length) return;
    if (tokens.length === 1) {
      const suggestion = suggestSkillSplit(tokens[0]);
      if (suggestion) {
        setPendingSkillSplit(suggestion);
        return;
      }
    }
    applySkills(tokens);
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

  const handleGenerateJd = async (targetSection?: string) => {
    if (jdRequestInFlight.current || isRefiningJd) return;
    if (!title.trim()) {
      setValidationError("Please enter a Job Title before generating the job description.");
      toast.error("Job Title is required to generate a JD.");
      return;
    }

    setValidationError(null);
    setJdAiError(null);
    jdRequestInFlight.current = true;
    const controller = new AbortController();
    jdRequestController.current = controller;
    setIsGeneratingJd(true);
    setJdGenerationStatus("QUEUED");
    try {
      const expMinVal = Number(minExperience || 0);
      const expMaxVal = maxExperience.trim() ? Number(maxExperience) : undefined;
      if (expMaxVal !== undefined && !Number.isNaN(expMaxVal) && expMaxVal < expMinVal) {
        setValidationError("Maximum experience cannot be less than minimum experience.");
        return;
      }

      const toneValue =
        jdStyle === "Concise" || jdStyle === "Detailed" ? "Professional" : jdStyle;
      const lengthValue =
        jdStyle === "Concise" ? "Short" : jdStyle === "Detailed" ? "Detailed" : "Standard";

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
        tone: toneValue,
        length: lengthValue,
        section: targetSection || undefined,
      };

      const raw = (await recruitmentApi.generateJobDescription(payload, controller.signal, setJdGenerationStatus)) as Record<string, unknown>;
      if (controller.signal.aborted) return;
      const markdown = formatAiResponseToMarkdown(raw, parsedBenefits.length > 0);
      if (!markdown) {
        setJdAiError("AI service returned an empty description. Please try again.");
        toast.error("AI service returned an empty description. Please try again.");
        return;
      }

      // Sync audited spelling/casing normalizations cleanly without dropping required entries
      const changes = Array.isArray(raw.normalization_changes)
        ? (raw.normalization_changes as NormalizationChangeItem[])
        : [];
      setNormalizationChanges(changes);
      if (typeof raw.job_title === "string" && raw.job_title.trim() && changes.some((c) => c.field === "job_title")) {
        setTitle(raw.job_title.trim());
      }
      if (typeof raw.location === "string" && raw.location.trim() && changes.some((c) => c.field === "location")) {
        setLocation(raw.location.trim());
      }
      if (Array.isArray(raw.required_skills) && raw.required_skills.length > 0 && skills.length > 0) {
        setSkills(raw.required_skills.map((s) => String(s).trim()).filter(Boolean));
      }

      const rawRecommended = Array.isArray(raw.recommended_skills)
        ? raw.recommended_skills.map((s) => String(s).trim()).filter(Boolean)
        : [];
      setRecommendedSkills(
        rawRecommended.filter(
          (rec) => !skills.some((req) => req.toLowerCase() === rec.toLowerCase()),
        ),
      );
      setValidationWarnings(
        Array.isArray(raw.validation_warnings)
          ? raw.validation_warnings.map((w) => String(w).trim()).filter(Boolean)
          : [],
      );
      setSuggestedCorrections(
        Array.isArray(raw.suggested_corrections)
          ? (raw.suggested_corrections as SuggestedCorrectionItem[])
          : [],
      );

      setJobDescription(markdown);
      setJdSyncToken((n) => n + 1);
      setHasGeneratedJd(true);
      toast.success(hasGeneratedJd ? "Job description regenerated" : "Job description generated");
    } catch (err) {
      if (axios.isCancel(err) || controller.signal.aborted) return;
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      const responseData = axios.isAxiosError(err) ? err.response?.data : undefined;
      const errorDetails = responseData && typeof responseData === "object" ? responseData as Record<string, unknown> : {};
      const requestId = typeof errorDetails.request_id === "string" ? errorDetails.request_id : "";
      const msg = (axios.isAxiosError(err) && err.code === "ECONNABORTED") || status === 504
        ? "The AI is taking longer than expected. Please retry or use the manual JD template."
        : status === 429
          ? "The AI is busy. Please try again shortly."
          : status === 401 || status === 403
            ? "Your session does not allow JD generation. Please sign in with a recruitment account."
            : status === 502 && errorDetails.code === "AI_INVALID_OUTPUT"
              ? "The AI could not produce a consistent JD. Please retry or use the manual JD template."
              : status === 404 || status === 502 || status === 503
                ? "The AI service is unavailable. Please retry or use the manual JD template."
              : !status && axios.isAxiosError(err)
                ? "Network error while generating the JD. Check your connection and retry."
                : getErrorMessage(err, "AI job description generation failed. Please retry or use the manual JD template.");
      const displayMessage = requestId ? `${msg} Reference ID: ${requestId}` : msg;
      setJdAiError(displayMessage);
      toast.error(displayMessage);
    } finally {
      jdRequestInFlight.current = false;
      jdRequestController.current = null;
      setIsGeneratingJd(false);
      setJdGenerationStatus(null);
    }
  };

  const cancelGenerateJd = () => {
    jdRequestController.current?.abort();
    setJdAiError(null);
  };

  const handleRefineJdAction = async (action: string) => {
    if (isGeneratingJd || isRefiningJd || !jobDescription.trim()) return;
    setJdAiError(null);
    setIsRefiningJd(true);
    try {
      const refined = await recruitmentApi.modifyJobDescription({
        current_jd: jobDescription,
        action,
      });
      const updatedText =
        typeof refined === "string"
          ? refined.trim()
          : refined && typeof refined === "object" && "formatted_jd" in refined
            ? String((refined as Record<string, unknown>).formatted_jd || "").trim()
            : "";
      if (!updatedText) {
        toast.error("AI returned an empty refined description.");
        return;
      }
      setJobDescription(updatedText);
      setJdSyncToken((n) => n + 1);
      toast.success("Job description refined");
    } catch (err) {
      const msg = getErrorMessage(err, "Unable to refine job description right now.");
      setJdAiError(msg);
      toast.error(msg);
    } finally {
      setIsRefiningJd(false);
    }
  };

  const handleApproveRecommendedSkill = (skillToAdd: string) => {
    setSkills((prev) =>
      prev.some((s) => s.toLowerCase() === skillToAdd.toLowerCase()) ? prev : [...prev, skillToAdd],
    );
    setRecommendedSkills((prev) =>
      prev.filter((s) => s.toLowerCase() !== skillToAdd.toLowerCase()),
    );
    if (jobDescription.trim()) {
      setJobDescription((prev) => appendSkillToMarkdown(prev, skillToAdd));
      setJdSyncToken((n) => n + 1);
    }
    toast.success(`Added '${skillToAdd}' to Required Skills`);
  };

  const handleInsertManualTemplate = () => {
    const expMin = Math.max(0, Number(minExperience || 0));
    const expMax = maxExperience.trim() ? Number(maxExperience) : null;
    const expSummary =
      experienceLevel === "Fresher" && expMin === 0 && (!expMax || expMax === 0)
        ? "0–1 years (Fresher / Entry-level)"
        : expMax !== null
          ? `${expMin}–${expMax} years${expMin === 0 ? " (Freshers and experienced candidates eligible)" : ""}`
          : `${expMin}+ years`;

    const template = buildRecruiterManualTemplate({
      title: title.trim(),
      department: resolvedDepartment,
      employmentTypeLabel:
        EMPLOYMENT_TYPES.find((t) => t.value === employmentType)?.label ?? "Full-time",
      workMode,
      location: location.trim(),
      experienceSummary: expSummary,
      skills,
      benefits: parsedBenefits,
    });
    setJobDescription(template);
    setJdSyncToken((n) => n + 1);
    setJdAiError(null);
    toast.info("Inserted structured manual template (not AI-generated). Customize before publishing.");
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

  const resolveDistributionAssets = useCallback(
    async (base: {
      id: string;
      title: string;
      publicUrl?: string | null;
      uniqueKey?: string | null;
      referralUrl?: string | null;
      referralCode?: string | null;
    }) => {
      let resolvedUniqueKey = base.uniqueKey || null;
      let resolvedPublicUrl = base.publicUrl
        ? sanitizePublicUrl(base.publicUrl)
        : getJobApplicationUrl(resolvedUniqueKey || base.id);
      let resolvedReferralUrl = base.referralUrl ? sanitizePublicUrl(base.referralUrl) : null;
      let resolvedReferralCode = base.referralCode || null;
      let resolvedQrDataUrl: string | null = null;
      let resolvedQrSvg: string | null = null;

      const [linkSettled, refSettled, qrSettled] = await Promise.allSettled([
        enablePublicUrl || enableQrSharing
          ? recruitmentApi.getSourcingLink(base.id)
          : Promise.resolve(null),
        referralEnabled && !resolvedReferralUrl
          ? recruitmentApi.getMyReferralLink(base.id)
          : Promise.resolve(null),
        enableQrSharing ? recruitmentApi.getJobQr(base.id) : Promise.resolve(null),
      ]);

      if (linkSettled.status === "fulfilled" && linkSettled.value && typeof linkSettled.value === "object") {
        const linkObj = linkSettled.value as Record<string, unknown>;
        if (typeof linkObj.unique_key === "string" && linkObj.unique_key.trim()) {
          resolvedUniqueKey = linkObj.unique_key.trim();
        }
        const rawLinkUrl =
          typeof linkObj.apply_url === "string"
            ? linkObj.apply_url
            : typeof linkObj.sourcing_link === "string"
              ? linkObj.sourcing_link
              : typeof linkObj.url === "string"
                ? linkObj.url
                : "";
        if (rawLinkUrl.trim()) {
          resolvedPublicUrl = sanitizePublicUrl(rawLinkUrl.trim());
        } else if (resolvedUniqueKey) {
          resolvedPublicUrl = getJobApplicationUrl(resolvedUniqueKey);
        }
      }

      if (referralEnabled) {
        if (refSettled.status === "fulfilled" && refSettled.value && typeof refSettled.value === "object") {
          const refObj = refSettled.value as Record<string, unknown>;
          if (typeof refObj.referral_code === "string" && refObj.referral_code.trim()) {
            resolvedReferralCode = refObj.referral_code.trim();
          }
          if (typeof refObj.referral_url === "string" && refObj.referral_url.trim()) {
            resolvedReferralUrl = sanitizePublicUrl(refObj.referral_url.trim());
          }
        }
        if (!resolvedReferralUrl) {
          if (resolvedReferralCode) {
            resolvedReferralUrl = `${resolvedPublicUrl}${resolvedPublicUrl.includes("?") ? "&" : "?"}ref=${encodeURIComponent(resolvedReferralCode)}`;
          } else {
            resolvedReferralUrl = `${getPublicAppUrl()}/dashboard/employee/referrals?job=${encodeURIComponent(base.id)}`;
          }
        }
      }

      if (enableQrSharing) {
        if (qrSettled.status === "fulfilled" && qrSettled.value && typeof qrSettled.value === "object") {
          const qrObj = qrSettled.value as Record<string, unknown>;
          const serverApply =
            typeof qrObj.apply_url === "string"
              ? sanitizePublicUrl(qrObj.apply_url)
              : typeof qrObj.url === "string"
                ? sanitizePublicUrl(qrObj.url)
                : "";
          if (serverApply) resolvedPublicUrl = serverApply;
          if (typeof qrObj.qr_data_url === "string") resolvedQrDataUrl = qrObj.qr_data_url;
          if (typeof qrObj.qr_svg === "string") resolvedQrSvg = qrObj.qr_svg;
          if (!resolvedQrDataUrl && typeof qrObj.objectUrl === "string") {
            resolvedQrDataUrl = qrObj.objectUrl;
          }
        }
        if (!resolvedQrDataUrl || !resolvedQrSvg) {
          try {
            const qrTarget = enablePublicUrl
              ? resolvedPublicUrl
              : resolvedReferralUrl || resolvedPublicUrl;
            const generated = await generateClientQrAssets(qrTarget);
            if (!resolvedQrDataUrl) resolvedQrDataUrl = generated.qrDataUrl;
            if (!resolvedQrSvg) resolvedQrSvg = generated.qrSvg;
          } catch {
            // Headless unit test environments without canvas ignore client fallback failure
          }
        }
      }

      return {
        id: base.id,
        title: base.title,
        uniqueKey: resolvedUniqueKey,
        publicUrl: enablePublicUrl ? resolvedPublicUrl : null,
        referralUrl: referralEnabled ? resolvedReferralUrl : null,
        referralCode: referralEnabled ? resolvedReferralCode : null,
        qrDataUrl: enableQrSharing ? resolvedQrDataUrl : null,
        qrSvg: enableQrSharing ? resolvedQrSvg : null,
      };
    },
    [enablePublicUrl, referralEnabled, enableQrSharing],
  );

  const handleCopyAssetUrl = async (url: string, kind: "public" | "referral", message: string) => {
    if (!url || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedAsset(kind);
      toast.success(message);
      setTimeout(() => setCopiedAsset(null), 2000);
    } catch {
      toast.error("Unable to copy URL.");
    }
  };

  const handleSubmitJob = async (
    targetStatus: "DRAFT" | "PUBLISHED",
    options?: { openDialog?: boolean },
  ) => {
    if (isSubmitting || isGeneratingAssets) return;
    const openDialog = options?.openDialog ?? true;

    if (targetStatus === "PUBLISHED" && publishedResult) {
      if (openDialog && (enablePublicUrl || referralEnabled || enableQrSharing)) {
        setShowPublishDialog(true);
      } else {
        setIsGeneratingAssets(true);
        try {
          const refreshed = await resolveDistributionAssets(publishedResult);
          setPublishedResult(refreshed);
          toast.success("Generated links and QR code refreshed!");
        } finally {
          setIsGeneratingAssets(false);
        }
      }
      return;
    }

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
        application_form_config: DEFAULT_APPLICATION_FORM_CONFIG,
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

      const resolvedAssets = await resolveDistributionAssets({
        id: jobId,
        title: String(created?.title ?? title.trim()),
        publicUrl: typeof created?.public_url === "string" ? created.public_url : null,
        uniqueKey: typeof created?.unique_key === "string" ? created.unique_key : null,
        referralUrl: typeof created?.referral_url === "string" ? created.referral_url : null,
        referralCode: typeof created?.referral_code === "string" ? created.referral_code : null,
      });

      setPublishedResult(resolvedAssets);
      const hasAnyEnabled = enablePublicUrl || referralEnabled || enableQrSharing;
      if (openDialog && hasAnyEnabled) {
        toast.success("Job published successfully!");
        setShowPublishDialog(true);
      } else if (hasAnyEnabled) {
        toast.success("Job published & selected links/QR generated!");
      } else {
        toast.success("Job published successfully!");
        void navigate({ to: "/dashboard/recruitment/jobs" });
      }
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
                  onChange={(e) => { setSkillInput(e.target.value); setPendingSkillSplit(null); }}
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
              {pendingSkillSplit && (
                <div className="rounded-md border p-2 text-sm" role="status">
                  Suggested skills: {pendingSkillSplit.join(", ")}
                  <div className="mt-2 flex gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => applySkills(pendingSkillSplit)}>Use suggested skills</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => applySkills([skillInput.trim()])}>Keep as one skill</Button>
                  </div>
                </div>
              )}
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
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-40">
                <Select value={jdStyle} onValueChange={setJdStyle}>
                  <SelectTrigger id="jd-style" aria-label="AI JD Style" className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {JD_GENERATION_STYLES.map((styleOpt) => (
                      <SelectItem key={styleOpt} value={styleOpt}>
                        {styleOpt}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="button"
                variant={hasGeneratedJd ? "outline" : "default"}
                size="sm"
                onClick={() => void handleGenerateJd()}
                disabled={isGeneratingJd || isRefiningJd || !title.trim()}
              >
                {isGeneratingJd ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Generating your job description...
                  </>
                ) : (
                  <>
                    <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                    {hasGeneratedJd ? "Regenerate JD" : "Generate JD with AI"}
                  </>
                )}
              </Button>
              {isGeneratingJd && jdGenerationStatus && (
                <span className="text-xs text-muted-foreground" role="status">{jdGenerationStatus === "QUEUED" ? "Queued" : jdGenerationStatus === "GENERATING" ? "Generating" : jdGenerationStatus === "VALIDATING" ? "Validating" : jdGenerationStatus}</span>
              )}
              {isGeneratingJd && (
                <Button type="button" variant="outline" size="sm" onClick={cancelGenerateJd}>
                  Cancel generation
                </Button>
              )}
            </div>
          </div>

          {/* Normalization & Ambiguity Feedback */}
          {(normalizationChanges.length > 0 || validationWarnings.length > 0 || suggestedCorrections.length > 0) && (
            <div className="rounded-xl border border-border/80 bg-muted/30 px-4 py-3 text-xs space-y-2">
              {normalizationChanges.length > 0 && (
                <div className="space-y-1">
                  <div className="font-medium text-foreground">
                    Input Normalization Applied:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {normalizationChanges.map((ch, idx) => (
                      <Badge key={`${ch.field}-${idx}`} variant="secondary" className="text-[11px] font-normal">
                        {ch.original} → {ch.normalized}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              {validationWarnings.map((warn, idx) => (
                <div key={idx} className="flex items-start gap-1.5 text-amber-600 dark:text-amber-400">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{warn}</span>
                </div>
              ))}
              {suggestedCorrections.map((item, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-muted-foreground">Suggested {item.field.replace("_", " ")}:</span>
                  {item.suggestions.map((opt) => (
                    <Button
                      key={opt}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => setTitle(opt)}
                    >
                      {opt}
                    </Button>
                  ))}
                </div>
              ))}
            </div>
          )}

          {/* AI Recommended Skills (Requires Recruiter Approval) */}
          {recommendedSkills.length > 0 && (
            <div className="rounded-xl border border-border bg-muted/20 px-4 py-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">
                  AI Recommended Skills (Approve to add as Required)
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => recommendedSkills.forEach((s) => handleApproveRecommendedSkill(s))}
                >
                  Approve All
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recommendedSkills.map((recSkill) => (
                  <Button
                    key={recSkill}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs gap-1"
                    onClick={() => handleApproveRecommendedSkill(recSkill)}
                  >
                    <Plus className="h-3 w-3 text-primary" />
                    {recSkill}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* AI Unavailable / Error Alert with Manual Template Fallback */}
          {jdAiError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
            >
              <div className="flex items-start gap-2 flex-1 min-w-0">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{jdAiError}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs bg-background text-foreground"
                onClick={handleInsertManualTemplate}
              >
                Insert Manual JD Template
              </Button>
            </div>
          )}

          {/* Section-wise & Quick AI Refinement Controls */}
          {jobDescription.trim() && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted-foreground mr-1">Refine:</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2.5 text-xs"
                disabled={isGeneratingJd || isRefiningJd}
                onClick={() => void handleGenerateJd("overview")}
              >
                Overview
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2.5 text-xs"
                disabled={isGeneratingJd || isRefiningJd}
                onClick={() => void handleGenerateJd("responsibilities")}
              >
                Responsibilities
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2.5 text-xs"
                disabled={isGeneratingJd || isRefiningJd}
                onClick={() => void handleGenerateJd("qualifications")}
              >
                Qualifications
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2.5 text-xs"
                disabled={isGeneratingJd || isRefiningJd}
                onClick={() => void handleRefineJdAction("concise")}
              >
                {isRefiningJd ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                More Concise
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2.5 text-xs"
                disabled={isGeneratingJd || isRefiningJd}
                onClick={() => void handleRefineJdAction("detailed")}
              >
                More Detailed
              </Button>
            </div>
          )}

          <RichTextJdEditor
            value={jobDescription}
            onChange={setJobDescription}
            syncToken={jdSyncToken}
            disabled={isSubmitting !== null || isGeneratingJd || isRefiningJd}
            placeholder="Write the job overview, key responsibilities, qualifications, and employment details, or click 'Generate JD with AI'."
          />
        </section>

        {/* 3. Public URL, Referral & QR Code (3 Options) */}
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Public URL, Referral & QR Code
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Enable and generate a Public URL, Employee Referral link, and scannable QR Code for
                this job.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant={publishedResult ? "outline" : "secondary"}
              disabled={
                isSubmitting !== null ||
                isGeneratingAssets ||
                (!enablePublicUrl && !referralEnabled && !enableQrSharing)
              }
              onClick={() => void handleSubmitJob("PUBLISHED", { openDialog: false })}
            >
              {isSubmitting === "PUBLISHED" || isGeneratingAssets ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  {publishedResult ? "Regenerate Assets" : "Generate All"}
                </>
              )}
            </Button>
          </div>

          <div className="space-y-3">
            {/* Option 1: Public URL */}
            <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Globe className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-foreground">1. Public URL</div>
                    <p className="text-xs text-muted-foreground">
                      Generate a direct public application link for candidates.
                    </p>
                  </div>
                </div>
                <Switch
                  id="enable-public-url"
                  aria-label="Enable Public URL"
                  checked={enablePublicUrl}
                  onCheckedChange={setEnablePublicUrl}
                />
              </div>

              {enablePublicUrl && (
                <div className="border-t border-border/60 pt-3">
                  {publishedResult?.publicUrl ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex-1 min-w-[200px] rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs text-foreground truncate select-all">
                        {publishedResult.publicUrl}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void handleCopyAssetUrl(
                            publishedResult.publicUrl!,
                            "public",
                            "Public URL copied!",
                          )
                        }
                      >
                        {copiedAsset === "public" ? (
                          <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        {copiedAsset === "public" ? "Copied" : "Copy Link"}
                      </Button>
                      <Button type="button" variant="ghost" size="sm" asChild>
                        <a
                          href={publishedResult.publicUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                          View Form
                        </a>
                      </Button>
                    </div>
                  ) : (
                    <div className="text-xs text-muted-foreground">
                      Ready to generate on Publish or click{" "}
                      <span className="font-medium text-foreground">Generate All</span>.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Option 2: Referral */}
            <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Gift className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-foreground">2. Referral</div>
                    <p className="text-xs text-muted-foreground">
                      Generate an employee referral link & list this job on the Employee Referral
                      Portal.
                    </p>
                  </div>
                </div>
                <Switch
                  id="referral-enabled"
                  aria-label="Enable Employee Referral"
                  checked={referralEnabled}
                  onCheckedChange={setReferralEnabled}
                />
              </div>

              {referralEnabled && (
                <div className="border-t border-border/60 pt-3 space-y-3">
                  {publishedResult?.referralUrl ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex-1 min-w-[200px] rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs text-foreground truncate select-all">
                          {publishedResult.referralUrl}
                        </div>
                        {publishedResult.referralCode && (
                          <Badge variant="secondary" className="font-mono text-[11px]">
                            Code: {publishedResult.referralCode}
                          </Badge>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            void handleCopyAssetUrl(
                              publishedResult.referralUrl!,
                              "referral",
                              "Referral link copied!",
                            )
                          }
                        >
                          {copiedAsset === "referral" ? (
                            <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="mr-1.5 h-3.5 w-3.5" />
                          )}
                          {copiedAsset === "referral" ? "Copied" : "Copy Referral"}
                        </Button>
                        <Button type="button" variant="ghost" size="sm" asChild>
                          <a
                            href={publishedResult.referralUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                            Open
                          </a>
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-muted-foreground">
                      Ready to generate on Publish or click{" "}
                      <span className="font-medium text-foreground">Generate All</span>.
                    </div>
                  )}

                  <div>
                    <button
                      type="button"
                      onClick={() => setShowReferralOptions((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      {showReferralOptions ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" />
                          Hide referral bonus & guidelines (Optional)
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" />
                          Configure referral bonus & guidelines (Optional)
                        </>
                      )}
                    </button>
                  </div>

                  {showReferralOptions && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                      <div className="space-y-1.5">
                        <Label htmlFor="referral-bonus">
                          Referral Bonus Amount ({currency}, Optional)
                        </Label>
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
                        <Label htmlFor="referral-eligibility">
                          Referral Eligibility (Optional)
                        </Label>
                        <Input
                          id="referral-eligibility"
                          value={referralEligibility}
                          onChange={(e) => setReferralEligibility(e.target.value)}
                          placeholder="e.g. All confirmed full-time employees except Hiring Managers"
                          maxLength={250}
                        />
                      </div>

                      <div className="space-y-1.5 sm:col-span-2">
                        <Label htmlFor="referral-instructions">
                          Referral Instructions (Optional)
                        </Label>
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
                </div>
              )}
            </div>

            {/* Option 3: QR Code */}
            <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <QrCode className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-foreground">3. QR Code</div>
                    <p className="text-xs text-muted-foreground">
                      Generate a scannable PNG & SVG QR code for instant mobile applications.
                    </p>
                  </div>
                </div>
                <Switch
                  id="enable-qr-sharing"
                  aria-label="Enable QR Code"
                  checked={enableQrSharing}
                  onCheckedChange={setEnableQrSharing}
                />
              </div>

              {enableQrSharing && (
                <div className="border-t border-border/60 pt-3">
                  {publishedResult ? (
                    <div className="flex flex-wrap items-center gap-4">
                      {publishedResult.qrDataUrl && (
                        <div className="rounded-lg border border-border bg-white p-1.5 shadow-sm shrink-0">
                          <img
                            src={publishedResult.qrDataUrl}
                            alt={`QR code for ${publishedResult.title}`}
                            className="h-20 w-20 object-contain"
                          />
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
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
                            const url =
                              publishedResult.publicUrl ||
                              publishedResult.referralUrl ||
                              getJobApplicationUrl(publishedResult.uniqueKey || publishedResult.id);
                            void downloadQrCodePng(
                              url,
                              `qr-${publishedResult.title}`,
                              publishedResult.qrDataUrl,
                            );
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
                            const url =
                              publishedResult.publicUrl ||
                              publishedResult.referralUrl ||
                              getJobApplicationUrl(publishedResult.uniqueKey || publishedResult.id);
                            void downloadQrCodeSvg(
                              url,
                              `qr-${publishedResult.title}`,
                              publishedResult.qrSvg,
                            );
                            toast.success("Downloaded QR code as SVG");
                          }}
                        >
                          <Download className="mr-1.5 h-3.5 w-3.5" />
                          SVG
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-muted-foreground">
                      Ready to generate PNG & SVG QR code on Publish or click{" "}
                      <span className="font-medium text-foreground">Generate All</span>.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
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
              disabled={isSubmitting !== null || isGeneratingAssets}
            >
              {isSubmitting === "PUBLISHED" ? (
                <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  Publishing...
                </>
              ) : publishedResult ? (
                <>
                  <QrCode className="mr-1.5 h-4 w-4" />
                  View Generated Assets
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

      {/* Publishing Success + Public URL + Referral + QR + Sharing Dialog */}
      {publishedResult && (
        <JobPublishSuccessDialog
          open={showPublishDialog}
          onOpenChange={setShowPublishDialog}
          jobId={publishedResult.id}
          jobTitle={publishedResult.title}
          publicUrl={publishedResult.publicUrl}
          uniqueKey={publishedResult.uniqueKey}
          referralUrl={publishedResult.referralUrl}
          referralCode={publishedResult.referralCode}
          initialQrDataUrl={publishedResult.qrDataUrl}
          initialQrSvg={publishedResult.qrSvg}
          showPublicUrl={enablePublicUrl}
          showReferral={referralEnabled}
          showQrCode={enableQrSharing}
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
