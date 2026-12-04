import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useParams } from "@tanstack/react-router";
import {
  AlertCircle,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck,
  Gift,
  Linkedin,
  Loader2,
  MapPin,
  Send,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { getErrorMessage } from "@/api/utils";
import { recruitmentApi } from "@/services/recruitmentApi";
import type { ApplicationFormConfig } from "@/features/admin/recruitment/types";

interface PublicJobDetail {
  id: string;
  title: string;
  slug: string;
  category?: string | null;
  department: string;
  designation?: string | null;
  employment_type: string;
  work_mode?: string | null;
  currency?: string | null;
  experience_level?: string | null;
  experience_required?: string | null;
  min_experience?: number;
  max_experience?: number | null;
  salary_visible?: boolean;
  min_salary?: number | string | null;
  max_salary?: number | string | null;
  location: string;
  vacancies?: number;
  job_description: string;
  responsibilities?: string | null;
  requirements?: string | null;
  benefits?: string | null;
  application_deadline?: string | null;
  referral_enabled?: boolean;
  application_form_config?: ApplicationFormConfig | null;
  company_name?: string;
  company_logo_url?: string | null;
  unique_key?: string | null;
  skills?: Array<{ id?: string; skill_name?: string } | string>;
}

const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".doc", ".docx"];

function resolveApiAssetUrl(pathOrUrl?: string | null): string | null {
  if (!pathOrUrl) return null;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const rawBase = ((import.meta.env.VITE_API_URL as string) || "https://api.ofc360.com")
    .trim()
    .replace(/\/+$/, "");
  const normalizedBase = /^https?:\/\//i.test(rawBase) ? rawBase : `https://${rawBase}`;
  return `${normalizedBase}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

function formatSalary(
  currency: string,
  minVal?: number | string | null,
  maxVal?: number | string | null,
): string | null {
  const minNum = minVal != null && minVal !== "" ? Number(minVal) : null;
  const maxNum = maxVal != null && maxVal !== "" ? Number(maxVal) : null;
  if (minNum == null && maxNum == null) return null;
  const fmt = (n: number) =>
    Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 0 }) : String(n);
  if (minNum != null && maxNum != null) return `${currency} ${fmt(minNum)} – ${fmt(maxNum)}`;
  if (minNum != null) return `From ${currency} ${fmt(minNum)}`;
  return `Up to ${currency} ${fmt(maxNum!)}`;
}

function formatEmploymentType(raw: string): string {
  const norm = raw.trim().toUpperCase().replace(/[-\s]+/g, "_");
  const map: Record<string, string> = {
    FULL_TIME: "Full-time",
    PART_TIME: "Part-time",
    CONTRACT: "Contract",
    INTERN: "Internship",
    INTERNSHIP: "Internship",
    TEMPORARY: "Temporary",
    FREELANCE: "Freelance",
  };
  return map[norm] || raw;
}

function readReferralQueryCode(): string {
  if (typeof window === "undefined") return "";
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get("ref") || "").trim();
  } catch {
    return "";
  }
}

export function CandidateJobApplicationPage() {
  const { ukey = "" } = useParams({ strict: false }) as { ukey?: string };
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [job, setJob] = useState<PublicJobDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  // Application form fields
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [currentLocation, setCurrentLocation] = useState("");
  const [totalExperience, setTotalExperience] = useState("0");
  const [relevantSkills, setRelevantSkills] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [coverLetter, setCoverLetter] = useState("");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [referralCode, setReferralCode] = useState<string>(() => readReferralQueryCode());

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedAppId, setSubmittedAppId] = useState<string | null>(null);

  useEffect(() => {
    const qRef = readReferralQueryCode();
    if (qRef) setReferralCode(qRef);
  }, []);

  useEffect(() => {
    if (!ukey) {
      setUnavailableReason("Invalid or missing job application link.");
      setLoading(false);
      return;
    }

    let cancelled = false;
    const fetchJob = async () => {
      setLoading(true);
      setUnavailableReason(null);
      setLogoFailed(false);
      try {
        const res = (await recruitmentApi.getPublicCareerByUkey(ukey)) as PublicJobDetail;
        if (!cancelled) {
          setJob(res);
        }
      } catch (err) {
        if (!cancelled) {
          setUnavailableReason(
            getErrorMessage(
              err,
              "This job position is closed, expired, or no longer accepting applications.",
            ),
          );
          setJob(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void fetchJob();
    return () => {
      cancelled = true;
    };
  }, [ukey]);

  const formCfg: ApplicationFormConfig = useMemo(() => {
    const raw = job?.application_form_config || {};
    return {
      skills: raw.skills || "optional",
      linkedin: raw.linkedin || "optional",
      cover_letter: raw.cover_letter || "optional",
      current_location: raw.current_location || "required",
    };
  }, [job]);

  const companyName = job?.company_name?.trim() || "OFC360";
  const companyInitials = companyName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "OF";
  const logoSrc = useMemo(() => resolveApiAssetUrl(job?.company_logo_url), [job?.company_logo_url]);

  const skillChips = useMemo(() => {
    if (!job?.skills) return [];
    return job.skills
      .map((s) => (typeof s === "string" ? s : s.skill_name || ""))
      .filter(Boolean);
  }, [job?.skills]);

  const salaryRangeText = useMemo(() => {
    if (!job?.salary_visible) return null;
    return formatSalary(job.currency || "INR", job.min_salary, job.max_salary);
  }, [job]);

  const experienceText = useMemo(() => {
    if (!job) return "";
    if (job.experience_required?.trim()) return job.experience_required.trim();
    if (job.experience_level === "Fresher") return "Fresher (0 years)";
    const minExp = job.min_experience ?? 0;
    const maxExp = job.max_experience;
    return maxExp != null ? `${minExp} – ${maxExp} years` : `${minExp}+ years`;
  }, [job]);

  const handleFileChange = (file?: File | null) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!hasAllowedExt) {
      toast.error("Please upload your resume as PDF, DOC, or DOCX.");
      return;
    }
    if (file.size > MAX_RESUME_BYTES) {
      toast.error("Resume file size must be 5 MB or less.");
      return;
    }
    if (file.size === 0) {
      toast.error("Selected resume file is empty.");
      return;
    }
    setResumeFile(file);
    setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !job) return;

    if (!fullName.trim()) {
      setSubmitError("Please enter your full name.");
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setSubmitError("Please enter a valid email address.");
      return;
    }
    if (!phone.trim() || phone.replace(/\D/g, "").length < 7) {
      setSubmitError("Please enter a valid mobile number.");
      return;
    }
    if (!currentLocation.trim()) {
      setSubmitError("Please enter your current city or location.");
      return;
    }
    const expNum = Number(totalExperience || 0);
    if (Number.isNaN(expNum) || expNum < 0) {
      setSubmitError("Total experience must be 0 or greater.");
      return;
    }
    if (!resumeFile) {
      setSubmitError("Please upload your resume (PDF, DOC, or DOCX).");
      return;
    }
    if (formCfg.skills === "required" && !relevantSkills.trim()) {
      setSubmitError("Relevant skills are required for this role.");
      return;
    }
    if (formCfg.linkedin === "required" && !linkedinUrl.trim()) {
      setSubmitError("LinkedIn profile URL is required for this role.");
      return;
    }
    if (formCfg.cover_letter === "required" && !coverLetter.trim()) {
      setSubmitError("A cover letter is required for this role.");
      return;
    }
    if (!privacyConsent) {
      setSubmitError("Please confirm the privacy consent checkbox to submit your application.");
      return;
    }

    setSubmitError(null);
    setSubmitting(true);

    try {
      const formData = new FormData();
      const nameParts = fullName.trim().split(/\s+/);
      const firstName = nameParts[0] || fullName.trim();
      const lastName = nameParts.slice(1).join(" ");

      formData.append("full_name", fullName.trim());
      formData.append("first_name", firstName);
      formData.append("last_name", lastName);
      formData.append("email", email.trim());
      formData.append("phone", phone.trim());
      formData.append("current_location", currentLocation.trim());
      formData.append("city", currentLocation.trim());
      formData.append("experience_years", String(expNum));
      if (relevantSkills.trim()) {
        formData.append("skills", relevantSkills.trim());
      }
      if (linkedinUrl.trim()) {
        formData.append("linkedin_url", linkedinUrl.trim());
      }
      if (coverLetter.trim()) {
        formData.append("cover_letter", coverLetter.trim());
      }
      if (referralCode && job.referral_enabled) {
        formData.append("referral_code", referralCode);
      }
      formData.append("privacy_consent", "true");
      formData.append("declaration_checked", "true");
      formData.append("resume_file", resumeFile);

      const res = (await recruitmentApi.applyPublicCareerByUkey(ukey, formData)) as Record<
        string,
        unknown
      >;
      setSubmittedAppId(String(res?.id || "SUBMITTED"));
      toast.success("Application submitted successfully!");
    } catch (err) {
      const msg = getErrorMessage(
        err,
        "Unable to submit your application. Please review your entries and try again.",
      );
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading job opening details...</p>
        </div>
      </div>
    );
  }

  if (unavailableReason || !job) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center space-y-4">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-destructive/10 text-destructive">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold text-foreground">Position Unavailable</h1>
          <p className="text-sm text-muted-foreground">
            {unavailableReason ||
              "This job posting is closed, expired, or no longer accepting applications."}
          </p>
        </div>
      </div>
    );
  }

  if (submittedAppId) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-8 text-center space-y-4">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-500/15 text-emerald-500">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-semibold text-foreground">Application Submitted</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Thank you, <span className="font-medium text-foreground">{fullName}</span>. Your
            application for <span className="font-medium text-foreground">{job.title}</span> at{" "}
            <span className="font-medium text-foreground">{companyName}</span> has been recorded.
          </p>
          <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
            Application Reference ID:{" "}
            <span className="font-mono font-medium text-foreground">{submittedAppId}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 sm:px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            {logoSrc && !logoFailed ? (
              <img
                src={logoSrc}
                alt={`${companyName} logo`}
                onError={() => setLogoFailed(true)}
                className="h-10 w-10 rounded-xl border border-border bg-background object-contain p-1 shrink-0"
              />
            ) : (
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-sm font-semibold text-primary border border-primary/20">
                {companyInitials}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm font-semibold text-foreground truncate">{companyName}</div>
              <div className="text-xs text-muted-foreground">Careers Application Portal</div>
            </div>
          </div>
          {referralCode && job.referral_enabled && (
            <Badge variant="secondary" className="shrink-0 gap-1 text-xs">
              <Gift className="h-3.5 w-3.5 text-primary" />
              Employee Referral Link
            </Badge>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 sm:px-6 py-8 space-y-6">
        {/* Job Header + Description */}
        <section className="rounded-2xl border border-border bg-card p-6 space-y-5">
          <div className="space-y-3">
            {job.category && (
              <Badge variant="outline" className="text-xs font-medium">
                {job.category}
              </Badge>
            )}
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
              {job.title}
            </h1>

            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs sm:text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-4 w-4 shrink-0" />
                {job.department}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 shrink-0" />
                {job.location}
                {job.work_mode ? ` (${job.work_mode})` : ""}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Briefcase className="h-4 w-4 shrink-0" />
                {formatEmploymentType(job.employment_type)}
              </span>
              {experienceText && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 shrink-0" />
                  {experienceText}
                </span>
              )}
              {job.application_deadline && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 shrink-0" />
                  Apply by {new Date(job.application_deadline).toLocaleDateString()}
                </span>
              )}
            </div>

            {salaryRangeText && (
              <div className="inline-flex items-center rounded-lg border border-border bg-muted/30 px-3 py-1.5 text-sm font-medium text-foreground">
                Compensation: {salaryRangeText}
              </div>
            )}

            {skillChips.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {skillChips.map((skill) => (
                  <Badge key={skill} variant="secondary" className="text-xs font-normal">
                    {skill}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-border pt-5 prose prose-sm dark:prose-invert max-w-none text-foreground [&_h2]:text-base [&_h2]:font-semibold [&_h2]:mt-4 [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_p]:mb-2.5">
            <ReactMarkdown>{job.job_description}</ReactMarkdown>
          </div>
        </section>

        {/* Application Form */}
        <section className="rounded-2xl border border-border bg-card p-6">
          <div className="mb-5">
            <h2 className="text-lg font-semibold text-foreground">Apply for this Position</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              No OFC360 employee account is required to apply. Fields marked * are required.
            </p>
          </div>

          {submitError && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="apply-full-name">Full Name *</Label>
                <Input
                  id="apply-full-name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="apply-email">Email Address *</Label>
                <Input
                  id="apply-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="apply-phone">Mobile Number *</Label>
                <Input
                  id="apply-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. +91 98765 43210"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="apply-location">Current Location *</Label>
                <Input
                  id="apply-location"
                  required
                  value={currentLocation}
                  onChange={(e) => setCurrentLocation(e.target.value)}
                  placeholder="City / State"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="apply-experience">Total Experience (Years) *</Label>
                <Input
                  id="apply-experience"
                  type="number"
                  min={0}
                  step="0.5"
                  required
                  value={totalExperience}
                  onChange={(e) => setTotalExperience(e.target.value)}
                  placeholder="0 for Fresher"
                />
              </div>

              {formCfg.linkedin !== "hidden" && (
                <div className="space-y-1.5">
                  <Label htmlFor="apply-linkedin" className="inline-flex items-center gap-1">
                    <Linkedin className="h-3.5 w-3.5" />
                    LinkedIn Profile {formCfg.linkedin === "required" ? "*" : "(Optional)"}
                  </Label>
                  <Input
                    id="apply-linkedin"
                    type="url"
                    required={formCfg.linkedin === "required"}
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                    placeholder="https://linkedin.com/in/your-profile"
                  />
                </div>
              )}
            </div>

            {formCfg.skills !== "hidden" && (
              <div className="space-y-1.5">
                <Label htmlFor="apply-skills">
                  Relevant Skills {formCfg.skills === "required" ? "*" : "(Optional)"}
                </Label>
                <Input
                  id="apply-skills"
                  required={formCfg.skills === "required"}
                  value={relevantSkills}
                  onChange={(e) => setRelevantSkills(e.target.value)}
                  placeholder="Comma-separated skills relevant to this role"
                />
              </div>
            )}

            {formCfg.cover_letter !== "hidden" && (
              <div className="space-y-1.5">
                <Label htmlFor="apply-cover-letter">
                  Cover Letter {formCfg.cover_letter === "required" ? "*" : "(Optional)"}
                </Label>
                <Textarea
                  id="apply-cover-letter"
                  rows={3}
                  required={formCfg.cover_letter === "required"}
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  placeholder="Briefly highlight why you are a good fit for this role..."
                />
              </div>
            )}

            {/* Resume Upload */}
            <div className="space-y-1.5">
              <Label htmlFor="apply-resume">Resume Upload (PDF, DOC, DOCX — Max 5 MB) *</Label>
              <input
                id="apply-resume"
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx"
                className="sr-only"
                onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
              />
              {resumeFile ? (
                <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-4 py-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileCheck className="h-5 w-5 text-emerald-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{resumeFile.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {(resumeFile.size / 1024).toFixed(0)} KB
                      </div>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setResumeFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    aria-label="Remove resume"
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-6 text-center hover:border-primary/60 hover:bg-muted/40 transition-colors"
                >
                  <UploadCloud className="h-6 w-6 text-primary" />
                  <span className="text-sm font-medium text-foreground">
                    Click to upload your resume
                  </span>
                  <span className="text-xs text-muted-foreground">PDF, DOC, or DOCX up to 5 MB</span>
                </button>
              )}
            </div>

            {/* Privacy Consent */}
            <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-muted/20 p-3.5">
              <Checkbox
                id="apply-privacy-consent"
                checked={privacyConsent}
                onCheckedChange={(checked) => setPrivacyConsent(checked === true)}
                className="mt-0.5"
              />
              <label
                htmlFor="apply-privacy-consent"
                className="text-xs leading-relaxed text-muted-foreground cursor-pointer"
              >
                I confirm that the details shared in this application are accurate and consent to{" "}
                {companyName} processing my application data for recruitment purposes. *
              </label>
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Submitting Application...
                </>
              ) : (
                <>
                  <Send className="mr-2 h-4 w-4" />
                  Submit Application
                </>
              )}
            </Button>
          </form>
        </section>
      </main>
    </div>
  );
}

export default CandidateJobApplicationPage;
