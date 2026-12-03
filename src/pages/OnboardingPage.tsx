import { useNavigate, Link, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Papa from "papaparse";
import { z } from "zod";
import {
  ArrowLeft, ArrowRight, Building2, CheckCircle2, ChevronLeft, Clock, Pencil,
  Plus, Trash2, Upload, UserCog, UserPlus, Users, Loader2, Stamp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Stepper } from "@/components/aurix/Stepper";
import { aurix, useAurix, uid, type Company, type Employee, type HR, type Manager } from "@/lib/aurix-store";
import {
  extractBrandingAssets,
  normalizeCurrencyCode,
  notifyCompanyBrandingChanged,
  resolveAssetUrl,
  syncCompanyBrandingToStore,
} from "@/lib/company-branding";
import { syncOnboardingCompanyToSettings } from "@/features/settings/api";
import { api, setTokens, getAccessToken } from "@/api";
import { useAuthReady, bootstrapAuth } from "@/lib/auth-bootstrap";
import { toast } from "sonner";

import { AuthLoadingScreen } from "@/features/auth/components/AuthLoadingScreen";
import { TimezoneSelect } from "@/components/common/TimezoneSelect";
import { CountrySelect } from "@/components/common/CountrySelect";
import { getDefaultTimezoneForCountry } from "@/lib/country-timezone-data";
import { getDefaultDashboardPath } from "@/lib/role-paths";
import { isOnboardingFlowEnabled } from "@/lib/onboarding-feature";
import {
  isInviteTokenActivated,
  isUserOnboardingComplete,
  markInviteTokenActivated,
  resolveOnboardingGuardRedirect,
} from "@/lib/onboarding-once";

const STEPS = ["Company", "Admin Profile", "HR Settings", "Departments & Designations", "Complete"];
const INDUSTRIES = ["Software", "Finance", "Healthcare", "Retail", "Manufacturing", "Education", "Other"];
const SIZES = ["1–10", "11–50", "51–200", "201–500", "501–1000", "1000+"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Maps the backend's onboarding_step (1-5) to the index of STEPS.
// 1 = Company, 2 = Admin profile, 3 = HR settings, 4 = Departments/Designations,
// 5 = Complete.
function backendStepToUiIndex(backendStep: number): number {
  return Math.max(0, Math.min(4, backendStep - 1));
}

// Recomputes departments + designations from whatever HR/Employee/Manager
// records exist so far and pushes them to the backend. Safe to call after
// every step because /onboarding/departments and /onboarding/designations
// replace the company's full list each time (delete-then-insert), so calling
// this repeatedly as the admin adds more people just keeps the list in sync.
async function syncDeptsAndDesignations(ws: ReturnType<typeof useAurix>) {
  const deptNames = Array.from(new Set([
    "Management",
    ...ws.hrs.map((h) => h.department),
    ...ws.employees.map((e) => e.department),
    ...ws.managers.map((m) => m.department),
  ].filter(Boolean)));
  const depts = deptNames.map((d, index) => ({
    department_code: d.substring(0, 3).toUpperCase() + "_" + (10 + index),
    department_name: d,
    description: `Department for ${d}`,
  }));
  await api.post("onboarding/departments", { departments: depts });

  const designations = Array.from(new Set([
    "Company Owner",
    ...ws.hrs.map((h) => h.designation),
    ...ws.employees.map((e) => e.designation),
    ...ws.managers.map((m) => m.designation),
  ].filter(Boolean)));
  await api.post("onboarding/designations", { designations });
}

// Builds the combined invite list from HR + Employees + Managers and pushes
// it once (called from the last data-entry step, Managers → Continue).
async function syncInvites(ws: ReturnType<typeof useAurix>) {
  const allInvites = [
    ...ws.hrs.map((h) => {
      const parts = h.fullName.split(" ");
      return {
        first_name: parts[0] || "HR",
        last_name: parts.slice(1).join(" ") || "Member",
        personal_email: h.email,
        phone: h.phone || "",
        department: h.department || "Human Resources",
        designation: h.designation || "HR Specialist",
      };
    }),
    ...ws.employees.map((e) => {
      const parts = e.fullName.split(" ");
      return {
        first_name: parts[0] || "Employee",
        last_name: parts.slice(1).join(" ") || "Member",
        personal_email: e.email,
        phone: e.phone || "",
        department: e.department || "Engineering",
        designation: e.designation || "Software Engineer",
      };
    }),
    ...ws.managers.map((m) => {
      const parts = m.fullName.split(" ");
      return {
        first_name: parts[0] || "Manager",
        last_name: parts.slice(1).join(" ") || "Member",
        personal_email: m.email,
        phone: m.phone || "",
        department: m.department || "Management",
        designation: m.designation || "Team Manager",
      };
    }),
  ].filter((x) => x.personal_email && x.first_name);

  allInvites.forEach((inv) => {
    const cleanPhone = (inv.phone || "").replace(/\D/g, "");
    inv.phone = cleanPhone;
  });

  if (allInvites.length > 0) {
    await api.post("onboarding/invite-employees", { employees: allInvites, skip: false });
  } else {
    await api.post("onboarding/invite-employees", { employees: [], skip: true });
  }
}

export function OnboardingPage() {
  const navigate = useNavigate();
  const ws = useAurix();
  const [step, setStep] = useState(0);

  const [loading, setLoading] = useState(false);

  const searchParams = useSearch({ strict: false }) as { token?: string };
  const token = searchParams?.token;
  const [tokenLoading, setTokenLoading] = useState(token ? true : false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [tokenAlreadyCompleted, setTokenAlreadyCompleted] = useState(false);
  const [empData, setEmpData] = useState<any>(null);

  // Activation form fields
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [profilePhoto, setProfilePhoto] = useState("");
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [acceptPolicies, setAcceptPolicies] = useState(false);
  const [activating, setActivating] = useState(false);

  const [justLoadedHrSummary, setJustLoadedHrSummary] = useState<{
    weekStart?: string;
    defaultShift?: string;
    timeFormat?: string;
    dateFormat?: string;
    financialYear?: string;
    leaveTemplate?: string;
    workingDays?: string[];
  } | null>(null);
  const [adminProfileDraft, setAdminProfileDraft] = useState<{
    firstName?: string;
    lastName?: string;
    phone?: string;
    designation?: string;
  } | null>(null);

  const justCompletedRef = useRef(false);

  useEffect(() => {
    if (!token) return;
    if (isInviteTokenActivated(token)) {
      const currentUser = aurix.get().user;
      if (currentUser && isUserOnboardingComplete(currentUser) && getAccessToken()) {
        navigate({ to: getDefaultDashboardPath(currentUser) as any, replace: true });
        return;
      }
      setTokenLoading(false);
      setTokenAlreadyCompleted(true);
      setTokenError("Onboarding already completed. This invitation link can only be used once.");
      return;
    }
    setTokenLoading(true);
    setTokenError(null);
    setTokenAlreadyCompleted(false);
    api.get(`onboarding/validate?token=${encodeURIComponent(token)}`)
      .then((res: any) => {
        if (res.success) {
          setEmpData(res.data);
          setPhone(res.data.phone || "");
        } else {
          const alreadyDone = Boolean(res.already_activated || res.data?.already_activated || res.onboarding_completed);
          if (alreadyDone) {
            markInviteTokenActivated(token);
            const currentUser = aurix.get().user;
            if (currentUser && isUserOnboardingComplete(currentUser) && getAccessToken()) {
              navigate({ to: getDefaultDashboardPath(currentUser) as any, replace: true });
              return;
            }
            setTokenAlreadyCompleted(true);
          }
          setTokenError(res.message || "Invitation expired. Request new invitation.");
        }
      })
      .catch((err: any) => {
        setTokenError(err.message || "Invitation expired. Request new invitation.");
      })
      .finally(() => {
        setTokenLoading(false);
      });
  }, [token, navigate]);

  const [resuming, setResuming] = useState(true);
  const [safetyTimedOut, setSafetyTimedOut] = useState(false);
  const statusFetchedRef = useRef(false);
  const authReady = useAuthReady();
  const hasAccessToken = Boolean(getAccessToken());

  useEffect(() => {
    const safetyTimer = setTimeout(() => {
      setResuming(false);
      setSafetyTimedOut(true);
      if (aurix.get().isRestoring) {
        aurix.set({ isRestoring: false });
      }
    }, 100);
    return () => clearTimeout(safetyTimer);
  }, []);

  useEffect(() => {
    const guardRedirect = resolveOnboardingGuardRedirect({
      user: ws.user,
      hasInviteToken: Boolean(token),
      inviteAlreadyActivated: isInviteTokenActivated(token),
      justCompleted: justCompletedRef.current,
    });
    if (guardRedirect) {
      setResuming(false);
      navigate({ to: guardRedirect as any, replace: true });
      return;
    }

    if (token) { setResuming(false); return; } // skip for employee onboarding
    if (!safetyTimedOut && (ws.isRestoring || !authReady)) return;

    const activeToken = getAccessToken();

    if (!ws.user) {
      if (activeToken) {
        void bootstrapAuth({ force: true });
        return;
      }
      navigate({ to: "/login" as any, replace: true });
      return;
    }

    if (!ws.user.emailVerified) {
      navigate({ to: "/verify-email" as any, replace: true });
      return;
    }

    if (isUserOnboardingComplete(ws.user)) {
      setResuming(false);
      navigate({ to: getDefaultDashboardPath(ws.user) as any, replace: true });
      return;
    }

    if (statusFetchedRef.current) return;
    statusFetchedRef.current = true;

    // Resume where the admin left off, using the backend as the source of truth.
    // If status/progress returns 404, 204, or fails (brand new user), initialize at Step 1.
    (async () => {
      try {
        let backendStep = 1;
        let backendCompleted = false;
        try {
          const statusRes: any = await api.get("onboarding/status");
          backendStep = statusRes?.current_step ?? statusRes?.data?.current_step ?? 1;
          backendCompleted = Boolean(
            statusRes?.onboarding_completed || statusRes?.data?.onboarding_completed,
          );
        } catch {
          // If 404, 204, or empty, start at Step 1 without treating as auth failure
          backendStep = 1;
        }

        if (backendCompleted) {
          const updatedUser = ws.user ? { ...ws.user, onboardingComplete: true } : null;
          if (updatedUser) {
            aurix.set({ user: updatedUser });
          }
          navigate({ to: getDefaultDashboardPath(updatedUser) as any, replace: true });
          return;
        }

        const savedCompanyName = getStoredCompanyName();

        try {
          const progressRes: any = await api.get("onboarding/progress");
          const progress = progressRes?.data ?? progressRes;
          if (progress?.onboarding_completed) {
            const updatedUser = ws.user ? { ...ws.user, onboardingComplete: true } : null;
            if (updatedUser) {
              aurix.set({ user: updatedUser });
            }
            navigate({ to: getDefaultDashboardPath(updatedUser) as any, replace: true });
            return;
          }
          if (progress) {
            const profile = progress.company_profile;
            const companyName =
              profile?.company_name ||
              profile?.companyName ||
              profile?.name ||
              progress.organization?.company_name ||
              progress.organization?.name ||
              progress.organization_name ||
              progress.company?.company_name ||
              progress.company?.name ||
              progress.company_name ||
              progress.companyName ||
              (ws.user as any)?.company_name ||
              (ws.user as any)?.companyName ||
              (ws.company?.name && ws.company.name !== "Workspace" ? ws.company.name : "") ||
              savedCompanyName ||
              "";

            if (companyName && companyName !== "Workspace" && typeof window !== "undefined") {
              try {
                window.sessionStorage?.setItem("ofc360_registered_company_name", companyName);
                window.localStorage?.setItem("ofc360_registered_company_name", companyName);
                window.sessionStorage?.setItem("company_name", companyName);
                window.localStorage?.setItem("company_name", companyName);
              } catch {
                /* ignore */
              }
            }

            const brandingAssets = extractBrandingAssets(progress);
            const resolvedLogoUrl = brandingAssets.logoUrl ?? ws.company?.logoUrl ?? undefined;
            const resolvedStampUrl = brandingAssets.stampUrl ?? ws.company?.stampUrl ?? undefined;
            const adminProf = (progress.admin_profile ?? {}) as Record<string, unknown>;
            const adminFirst =
              typeof adminProf.first_name === "string" ? adminProf.first_name.trim() : "";
            const adminLast =
              typeof adminProf.last_name === "string" ? adminProf.last_name.trim() : "";
            const adminFullName = [adminFirst, adminLast].filter(Boolean).join(" ");
            const adminPhone =
              typeof adminProf.mobile_number === "string" ? adminProf.mobile_number : "";
            const adminDesignation =
              typeof adminProf.designation === "string" ? adminProf.designation : "";

            if (adminFirst || adminLast || adminPhone || adminDesignation) {
              setAdminProfileDraft({
                firstName: adminFirst || undefined,
                lastName: adminLast || undefined,
                phone: adminPhone || undefined,
                designation: adminDesignation || undefined,
              });
            }

            const hrProf = (progress.hr_settings ?? {}) as Record<string, unknown>;
            if (hrProf && Object.keys(hrProf).length > 0) {
              setJustLoadedHrSummary({
                workingDays: Array.isArray(hrProf.working_days)
                  ? (hrProf.working_days as string[])
                  : undefined,
                weekStart:
                  typeof hrProf.week_start_day === "string" ? hrProf.week_start_day : undefined,
                defaultShift:
                  typeof hrProf.default_shift === "string" ? hrProf.default_shift : undefined,
                timeFormat:
                  typeof hrProf.time_format === "string" ? hrProf.time_format : undefined,
                dateFormat:
                  typeof hrProf.date_format === "string" ? hrProf.date_format : undefined,
                financialYear:
                  typeof hrProf.financial_year === "string" ? hrProf.financial_year : undefined,
                leaveTemplate:
                  typeof hrProf.leave_policy_template === "string"
                    ? hrProf.leave_policy_template
                    : undefined,
              });
            }

            aurix.set({
              user: ws.user
                ? {
                    ...ws.user,
                    fullName: adminFullName || ws.user.fullName,
                    phone: adminPhone || ws.user.phone,
                    company_name: companyName || ws.user.company_name,
                    companyName: companyName || ws.user.companyName,
                  }
                : null,
              company: {
                ...(ws.company ?? {}),
                id: ws.company?.id ?? uid("co"),
                name: companyName,
                logoUrl: resolvedLogoUrl,
                logoDataUrl: brandingAssets.logoDataUrl ?? resolvedLogoUrl ?? ws.company?.logoDataUrl ?? undefined,
                stampUrl: resolvedStampUrl,
                stampDataUrl: brandingAssets.stampDataUrl ?? resolvedStampUrl ?? ws.company?.stampDataUrl ?? undefined,
                company_logo: brandingAssets.rawLogo ?? ws.company?.company_logo,
                company_logo_url: resolvedLogoUrl ?? ws.company?.company_logo_url,
                company_stamp: brandingAssets.rawStamp ?? ws.company?.company_stamp,
                company_stamp_url: resolvedStampUrl ?? ws.company?.company_stamp_url,
                industry: profile?.industry ?? ws.company?.industry ?? "",
                size: profile?.company_size ?? ws.company?.size ?? "",
                website: brandingAssets.website ?? ws.company?.website ?? "",
                email: brandingAssets.email ?? ws.company?.email ?? ws.user?.email ?? "",
                phone: brandingAssets.phone ?? ws.company?.phone ?? "",
                address: brandingAssets.address ?? ws.company?.address ?? "",
                country: brandingAssets.country ?? ws.company?.country ?? "",
                state: brandingAssets.state ?? ws.company?.state ?? "",
                city: brandingAssets.city ?? ws.company?.city ?? "",
                timezone: brandingAssets.timezone ?? ws.company?.timezone ?? "UTC",
                currency: brandingAssets.currency ?? ws.company?.currency ?? "",
              } as any,
            });
            notifyCompanyBrandingChanged();
          }
        } catch {
          // Progress fetch failed or 404 (brand new company) - start with default empty profile and registered company name
          const fallbackCoName =
            (ws.user as any)?.company_name ||
            (ws.user as any)?.companyName ||
            (ws.company?.name && ws.company.name !== "Workspace" ? ws.company.name : "") ||
            savedCompanyName ||
            "";

          if (fallbackCoName && (!ws.company?.name || ws.company.name === "Workspace")) {
            aurix.set({
              user: ws.user
                ? {
                    ...ws.user,
                    company_name: fallbackCoName || ws.user.company_name,
                    companyName: fallbackCoName || ws.user.companyName,
                  }
                : null,
              company: {
                ...(ws.company ?? { id: uid("co") }),
                name: fallbackCoName,
                email: ws.company?.email || ws.user?.email || "",
              } as any,
            });
          }
        }

        setStep(backendStepToUiIndex(backendStep));
      } catch (err) {
        // Fall back to Step 1 Company
        setStep(0);
      } finally {
        setResuming(false);
      }
    })();
  }, [ws.user, ws.isRestoring, navigate, token, safetyTimedOut, authReady]);

  function next() { setStep((s) => Math.min(STEPS.length - 1, s + 1)); }
  function back() { setStep((s) => Math.max(0, s - 1)); }
  function goto(i: number) { setStep(i); }

  async function finish() {
    setLoading(true);
    try {
      const completeRes = await api.post("onboarding/complete");
      justCompletedRef.current = true;

      const completedAssets = extractBrandingAssets(completeRes);
      if (completedAssets.logoUrl || completedAssets.stampUrl || completedAssets.name) {
        syncCompanyBrandingToStore({
          name: completedAssets.name,
          logoUrl: completedAssets.logoUrl ?? undefined,
          logoDataUrl: completedAssets.logoDataUrl ?? undefined,
          stampUrl: completedAssets.stampUrl ?? undefined,
          stampDataUrl: completedAssets.stampDataUrl ?? undefined,
          company_logo: completedAssets.rawLogo,
          company_logo_url: completedAssets.logoUrl ?? undefined,
          company_stamp: completedAssets.rawStamp,
          company_stamp_url: completedAssets.stampUrl ?? undefined,
        });
      }
      if (ws.company?.name) {
        await syncOnboardingCompanyToSettings({
          name: ws.company.name,
          contactEmail: ws.company.email || "",
          contactPhone: ws.company.phone || "",
          website: ws.company.website || "",
          address: ws.company.address || "",
          city: ws.company.city || "",
          state: ws.company.state || "",
          country: ws.company.country || "",
          timezone: ws.company.timezone || "UTC",
          currency: ws.company.currency || "",
        });
      }
      notifyCompanyBrandingChanged();

      if (ws.user) {
        aurix.set({ user: { ...ws.user, onboardingComplete: true } });
      }
      setStep(5);
    } catch (err: any) {
      toast.error(err.message || "Failed to complete onboarding. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (token) {
    if (tokenLoading) {
      return (
        <div className="relative min-h-screen flex items-center justify-center bg-background">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={{ background: "var(--gradient-hero)" }} />
          <div className="text-center space-y-4">
            <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
            <p className="text-sm text-muted-foreground">Validating your invitation...</p>
          </div>
        </div>
      );
    }

    if (tokenError) {
      return (
        <div className="relative min-h-screen flex items-center justify-center bg-background p-6">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={{ background: "var(--gradient-hero)" }} />
          <div className="max-w-md w-full rounded-2xl border border-border bg-card/70 p-8 text-center shadow-elegant backdrop-blur-xl">
            <div className={`mx-auto mb-6 grid h-12 w-12 place-items-center rounded-xl ${tokenAlreadyCompleted ? "bg-emerald-500/10 text-emerald-500" : "bg-destructive/10 text-destructive"}`}>
              {tokenAlreadyCompleted ? <CheckCircle2 className="h-6 w-6" /> : <Clock className="h-6 w-6" />}
            </div>
            <h2 className="font-display text-xl font-semibold tracking-tight text-foreground">
              {tokenAlreadyCompleted ? "Onboarding Already Completed" : "Invitation Unavailable"}
            </h2>
            <p className="mt-3 text-sm text-muted-foreground">
              {tokenAlreadyCompleted
                ? "Your onboarding has already been completed. This setup step can only be done once."
                : tokenError}
            </p>
            <div className="mt-6">
              {tokenAlreadyCompleted && ws.user && getAccessToken() ? (
                <Button
                  onClick={() => navigate({ to: getDefaultDashboardPath(ws.user) as any, replace: true })}
                  className="w-full"
                >
                  Go to Dashboard
                </Button>
              ) : (
                <Button onClick={() => navigate({ to: "/login", replace: true })} className="w-full">
                  Go to Login
                </Button>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (empData) {
      const handleActivate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!password) {
          return toast.error("Password is required");
        }
        if (password.length < 8) {
          return toast.error("Password must be at least 8 characters long");
        }
        if (!/[A-Z]/.test(password)) {
          return toast.error("Password must contain at least 1 uppercase letter");
        }
        if (!/[a-z]/.test(password)) {
          return toast.error("Password must contain at least 1 lowercase letter");
        }
        if (!/[0-9]/.test(password)) {
          return toast.error("Password must contain at least 1 number");
        }
        if (!/[^A-Za-z0-9]/.test(password)) {
          return toast.error("Password must contain at least 1 special character");
        }
        if (password !== confirmPassword) {
          return toast.error("Passwords do not match");
        }
        if (!acceptPolicies) {
          return toast.error("You must accept the company policies and terms of service");
        }

        setActivating(true);
        try {
          const res: any = await api.post("onboarding/activate", {
            token,
            password,
            phone,
            emergency_contact_name: emergencyName || null,
            emergency_contact_phone: emergencyPhone || null,
            profile_photo_url: profilePhoto || null,
          });

          if (res.success) {
            markInviteTokenActivated(token);
            toast.success("Account activated successfully! Logging you in...");
            // Save user to aurix store with onboardingComplete enforced true
            if (res.data?.user) {
              aurix.set({
                user: {
                  ...res.data.user,
                  emailVerified: true,
                  onboardingComplete: true,
                },
              });
            }
            // Save tokens via API client (correct storage key)
            if (res.data?.access_token && res.data?.refresh_token) {
              setTokens({
                accessToken: res.data.access_token,
                refreshToken: res.data.refresh_token,
              });
            }
            // Existing invitations still activate accounts while onboarding is paused.
            const role = res.data?.user?.role;
            if (!isOnboardingFlowEnabled) {
              navigate({ to: getDefaultDashboardPath(res.data?.user) as any, replace: true });
            } else if (role === "admin" || role === "hr" || role === "hr_admin") {
              navigate({ to: "/dashboard", replace: true });
            } else if (role === "manager") {
              navigate({ to: "/dashboard/manager", replace: true });
            } else {
              navigate({ to: "/verify-documents" as any, replace: true });
            }
          } else {
            if (res.already_activated || res.onboarding_completed) {
              markInviteTokenActivated(token);
              setTokenAlreadyCompleted(true);
              setTokenError(res.message || "Onboarding already completed.");
            }
            toast.error(res.message || "Failed to activate account. Please try again.");
          }
        } catch (err: any) {
          toast.error(err.message || "Failed to activate account. Please try again.");
        } finally {
          setActivating(false);
        }
      };

      return (
        <div className="relative min-h-screen overflow-hidden bg-background">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={{ background: "var(--gradient-hero)" }} />
          <header className="flex items-center justify-between px-6 py-5 sm:px-10">
            <Link to="/dashboard" className="inline-flex items-center gap-2">
              <span className="font-display text-lg font-semibold tracking-tight">OFC360</span>
            </Link>
            <span className="text-xs text-muted-foreground">Account Setup</span>
          </header>

          <div className="mx-auto max-w-2xl px-6 pb-16 sm:px-10">
            <div className="rounded-2xl border bg-card/70 p-6 shadow-elegant backdrop-blur-xl sm:p-8" style={{ borderColor: "var(--glass-border)" }}>
              <div className="mb-6 flex items-start gap-4">
                <div className="grid h-11 w-11 place-items-center rounded-xl text-brand-foreground shadow-glow" style={{ background: "var(--gradient-brand)" }}>
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-semibold tracking-tight">Complete Your Account Setup</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Welcome! Please fill in the details below to activate your employee profile.</p>
                </div>
              </div>

              <form onSubmit={handleActivate} className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Employee ID</Label>
                    <Input value={empData.employee_code || "Not assigned"} readOnly disabled className="bg-muted/50 cursor-not-allowed opacity-80" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Full Name</Label>
                    <Input value={`${empData.first_name} ${empData.last_name}`} readOnly disabled className="bg-muted/50 cursor-not-allowed opacity-80" />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-xs">Email</Label>
                    <Input value={empData.personal_email} readOnly disabled className="bg-muted/50 cursor-not-allowed opacity-80" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Department</Label>
                    <Input value={empData.department} readOnly disabled className="bg-muted/50 cursor-not-allowed opacity-80" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Designation</Label>
                    <Input value={empData.designation} readOnly disabled className="bg-muted/50 cursor-not-allowed opacity-80" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Joining Date</Label>
                    <Input value={empData.joining_date} readOnly disabled className="bg-muted/50 cursor-not-allowed opacity-80" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Phone Number</Label>
                    <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Enter phone number" required />
                  </div>

                  <div className="border-t border-border sm:col-span-2 my-2" />

                  <div className="space-y-1.5">
                    <Label className="text-xs">Password</Label>
                    <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Create a strong password" required />
                    <p className="text-[11px] text-muted-foreground">
                      Min 8 chars · 1 uppercase · 1 lowercase · 1 number · 1 special character
                    </p>
                    {password && (
                      <div className="flex gap-1 mt-1">
                        {[
                          password.length >= 8,
                          /[A-Z]/.test(password),
                          /[a-z]/.test(password),
                          /[0-9]/.test(password),
                          /[^A-Za-z0-9]/.test(password),
                        ].map((ok, i) => (
                          <div
                            key={i}
                            className={`h-1 flex-1 rounded-full transition-colors ${ok ? "bg-emerald-500" : "bg-muted"}`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Confirm Password</Label>
                    <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Verify your password" required />
                    {confirmPassword && (
                      <p className={`text-[11px] ${password === confirmPassword ? "text-emerald-500" : "text-destructive"}`}>
                        {password === confirmPassword ? "✓ Passwords match" : "✗ Passwords do not match"}
                      </p>
                    )}
                  </div>

                  <div className="border-t border-border sm:col-span-2 my-2" />
                  <h3 className="text-sm font-medium sm:col-span-2">Additional Information (Optional)</h3>

                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-xs">Profile Photo URL</Label>
                    <Input value={profilePhoto} onChange={(e) => setProfilePhoto(e.target.value)} placeholder="https://example.com/photo.jpg" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Emergency Contact Name</Label>
                    <Input value={emergencyName} onChange={(e) => setEmergencyName(e.target.value)} placeholder="Contact Name" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Emergency Contact Phone</Label>
                    <Input value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} placeholder="Contact Phone" />
                  </div>
                </div>

                <div className="flex items-start gap-2.5 mt-4">
                  <Checkbox id="terms" checked={acceptPolicies} onCheckedChange={(checked) => setAcceptPolicies(checked === true)} />
                  <Label htmlFor="terms" className="text-xs text-muted-foreground leading-normal cursor-pointer select-none">
                    I accept the company policies, code of conduct, and employee terms of service.
                  </Label>
                </div>

                <div className="flex justify-end mt-6">
                  <Button type="submit" disabled={activating} className="w-full sm:w-auto">
                    {activating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Activate Account & Login
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      );
    }
  }

  if (resuming) {
    return (
      <div className="relative min-h-screen flex items-center justify-center bg-background">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={{ background: "var(--gradient-hero)" }} />
        <div className="text-center space-y-4">
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
          <p className="text-sm text-muted-foreground">Restoring your progress...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={{ background: "var(--gradient-hero)" }} />
      <header className="flex items-center justify-between px-6 py-5 sm:px-10">
        <Link to="/dashboard" className="inline-flex items-center gap-2">
          <span className="font-display text-lg font-semibold tracking-tight">OFC360</span>
        </Link>
        <span className="text-xs text-muted-foreground">Step {Math.min(step + 1, 5)} of 5</span>
      </header>

      <div className="mx-auto max-w-5xl px-6 pb-16 sm:px-10">
        <div className="mb-8 flex justify-center">
          <Stepper steps={STEPS} current={Math.min(step, 4)} />
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
          >
            {step === 0 ? <CompanyStep onNext={next} /> : null}
            {step === 1 ? <AdminProfileStep initialData={adminProfileDraft} onSaved={setAdminProfileDraft} onNext={next} onBack={back} /> : null}
            {step === 2 ? <HRSettingsStep initialData={justLoadedHrSummary} onSaved={setJustLoadedHrSummary} onNext={next} onBack={back} /> : null}
            {step === 3 ? <DepartmentsDesignationsStep onNext={next} onBack={back} /> : null}
            {step === 4 ? <ReviewStep hrSummary={justLoadedHrSummary} onBack={back} onFinish={finish} onEdit={goto} loading={loading} /> : null}
            {step === 5 ? <SuccessStep /> : null}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function StepCard({ title, description, icon: Icon, children, footer }: {
  title: string; description?: string; icon: any; children: React.ReactNode; footer?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border bg-card/70 p-6 shadow-elegant backdrop-blur-xl sm:p-8" style={{ borderColor: "var(--glass-border)" }}>
      <div className="mb-6 flex items-start gap-4">
        <div className="grid h-11 w-11 place-items-center rounded-xl text-brand-foreground shadow-glow" style={{ background: "var(--gradient-brand)" }}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
          {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
        </div>
      </div>
      {children}
      {footer ? <div className="mt-8 flex items-center justify-between border-t border-border pt-6">{footer}</div> : null}
    </div>
  );
}

export function getStoredCompanyName(): string {
  if (typeof window === "undefined") return "";
  try {
    const direct =
      window.sessionStorage?.getItem("ofc360_registered_company_name") ||
      window.localStorage?.getItem("ofc360_registered_company_name") ||
      window.sessionStorage?.getItem("company_name") ||
      window.localStorage?.getItem("company_name") ||
      "";
    if (direct && direct !== "Workspace") return direct;

    const pendingAuth = window.sessionStorage?.getItem("aurix_pending_auth");
    if (pendingAuth) {
      const parsed = JSON.parse(pendingAuth);
      if (parsed.companyName && parsed.companyName !== "Workspace") return parsed.companyName;
      if (parsed.company_name && parsed.company_name !== "Workspace") return parsed.company_name;
    }

    const ws = aurix.get();
    const wsUserCo = (ws.user as any)?.company_name || (ws.user as any)?.companyName;
    if (wsUserCo && wsUserCo !== "Workspace") return wsUserCo;
    if (ws.company?.name && ws.company.name !== "Workspace") return ws.company.name;

    const activeToken = getAccessToken();
    if (activeToken) {
      try {
        const parts = activeToken.split(".");
        if (parts.length === 3) {
          const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
          const payload = JSON.parse(atob(b64));
          const jwtOrg =
            payload?.company_name ||
            payload?.companyName ||
            payload?.org_name ||
            payload?.organization_name ||
            payload?.company ||
            payload?.organization;
          if (typeof jwtOrg === "string" && jwtOrg.trim() && jwtOrg !== "Workspace") {
            return jwtOrg.trim();
          }
          if (typeof jwtOrg === "object" && jwtOrg?.name && typeof jwtOrg.name === "string" && jwtOrg.name !== "Workspace") {
            return jwtOrg.name.trim();
          }
        }
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
  return "";
}

function CompanyStep({ onNext }: { onNext: () => void }) {
  const ws = useAurix();
  const registeredName = getStoredCompanyName();
  const userCompanyName = (ws.user as any)?.company_name || (ws.user as any)?.companyName || "";
  const companyStoreName = ws.company?.name && ws.company.name !== "Workspace" ? ws.company.name : "";
  const initialName = companyStoreName || userCompanyName || registeredName || "";
  const initialEmail = ws.company?.email || ws.user?.email || "";

  const [c, setC] = useState<Company>({
    ...(ws.company ?? ({ id: uid("co") } as Company)),
    name: initialName,
    email: initialEmail,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [logoPreviewError, setLogoPreviewError] = useState(false);
  const [stampPreviewError, setStampPreviewError] = useState(false);
  const editedFields = useRef<Set<string>>(new Set());
  const logoFileRef = useRef<File | null>(null);
  const stampFileRef = useRef<File | null>(null);

  const wsCompany = ws.company;
  const wsUser = ws.user;

  useEffect(() => {
    const userCoName = (wsUser as any)?.company_name || (wsUser as any)?.companyName || "";
    const storeCoName = wsCompany?.name && wsCompany.name !== "Workspace" ? wsCompany.name : "";
    const effectiveName =
      storeCoName ||
      userCoName ||
      getStoredCompanyName() ||
      "";
    const effectiveEmail = wsCompany?.email || wsUser?.email || "";

    setC((prev) => {
      let changed = false;
      const next = { ...prev };
      const canUpdateName =
        (!next.name || next.name === "Workspace" || !editedFields.current.has("name")) &&
        effectiveName &&
        next.name !== effectiveName;

      if (canUpdateName) {
        next.name = effectiveName;
        changed = true;
      }
      if (!editedFields.current.has("email") && effectiveEmail && !next.email) {
        next.email = effectiveEmail;
        changed = true;
      }
      if (wsCompany) {
        const fields: (keyof Company)[] = [
          "logoUrl",
          "logoDataUrl",
          "stampUrl",
          "stampDataUrl",
          "industry",
          "size",
          "website",
          "phone",
          "address",
          "city",
          "state",
          "country",
          "timezone",
        ];
        for (const field of fields) {
          if (!editedFields.current.has(field)) {
            const val = wsCompany[field];
            if (val !== undefined && val !== null && val !== "" && next[field] !== val) {
              (next as any)[field] = val;
              changed = true;
            }
          }
        }
        if (wsCompany.id && next.id !== wsCompany.id) {
          next.id = wsCompany.id;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [wsCompany, wsUser]);

  function set<K extends keyof typeof c>(k: K, v: any) {
    editedFields.current.add(k as string);
    setC((p) => ({ ...p, [k]: v }));
  }

  function onLogo(file: File | null) {
    if (!file) return;
    logoFileRef.current = file;
    editedFields.current.add("logoDataUrl");
    editedFields.current.add("logoUrl");
    setLogoPreviewError(false);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setC((p) => ({ ...p, logoDataUrl: dataUrl, logoUrl: dataUrl }));
    };
    reader.readAsDataURL(file);
  }

  function onStamp(file: File | null) {
    if (!file) return;
    stampFileRef.current = file;
    editedFields.current.add("stampDataUrl");
    editedFields.current.add("stampUrl");
    setStampPreviewError(false);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setC((p) => ({ ...p, stampDataUrl: dataUrl, stampUrl: dataUrl }));
    };
    reader.readAsDataURL(file);
  }

  async function submit() {
    const fe: Record<string, string> = {};
    if (!c.name) fe.name = "Required";
    if (!c.industry) fe.industry = "Required";
    if (!c.size) fe.size = "Required";
    if (!c.email) fe.email = "Required";
    if (!c.country) fe.country = "Required";
    if (Object.keys(fe).length) { setErrors(fe); return; }
    
    setLoading(true);
    try {
      // 1. Submit company profile
      const rawLogoValue = c.logoDataUrl || c.logoUrl || null;
      const rawStampValue = c.stampDataUrl || c.stampUrl || null;
      const resolvedCurrency =
        normalizeCurrencyCode(c.currency) ||
        (c.country?.trim().toLowerCase() === "india" ? "INR" : "USD");
      const companyPayload = {
        company_name: c.name,
        company_logo: rawLogoValue,
        company_stamp: rawStampValue,
        industry: c.industry,
        company_size: c.size,
        country: c.country,
        state: c.state || null,
        city: c.city || null,
        timezone: c.timezone || "UTC",
        currency: resolvedCurrency,
      };
      const saveRes = await api.post("onboarding/company", companyPayload);
      const savedAssets = extractBrandingAssets(saveRes);

      // Mirror complete company fields (including email, phone, website, address & file assets) to Settings
      const settingsSynced = await syncOnboardingCompanyToSettings(
        {
          name: c.name,
          contactEmail: c.email || "",
          contactPhone: c.phone || "",
          website: c.website || "",
          address: c.address || "",
          city: c.city || "",
          state: c.state || "",
          country: c.country || "",
          timezone: c.timezone || "UTC",
          currency: resolvedCurrency,
        },
        {
          logoFile: logoFileRef.current,
          stampFile: stampFileRef.current,
        },
      );

      const nextLogoUrl =
        settingsSynced.logoUrl ?? savedAssets.logoUrl ?? resolveAssetUrl(rawLogoValue) ?? undefined;
      const nextStampUrl =
        settingsSynced.stampUrl ?? savedAssets.stampUrl ?? resolveAssetUrl(rawStampValue) ?? undefined;

      syncCompanyBrandingToStore({
        ...c,
        currency: resolvedCurrency,
        logoUrl: nextLogoUrl,
        logoDataUrl: savedAssets.logoDataUrl ?? (rawLogoValue?.startsWith("data:") ? rawLogoValue : nextLogoUrl),
        stampUrl: nextStampUrl,
        stampDataUrl: savedAssets.stampDataUrl ?? (rawStampValue?.startsWith("data:") ? rawStampValue : nextStampUrl),
        company_logo: savedAssets.rawLogo ?? rawLogoValue ?? undefined,
        company_logo_url: nextLogoUrl,
        company_stamp: savedAssets.rawStamp ?? rawStampValue ?? undefined,
        company_stamp_url: nextStampUrl,
      });
      notifyCompanyBrandingChanged();
      onNext();
    } catch (err: any) {
      toast.error(err.message || "Failed to save company details. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <StepCard
      title="Tell us about your company"
      description="This sets up your workspace identity. You can edit any of it later."
      icon={Building2}
      footer={
        <>
          <span />
          <Button onClick={submit} disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Continue
            {!loading ? <ArrowRight className="ml-2 h-4 w-4" /> : null}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <Label>Company logo</Label>
          <div className="mt-2 flex items-center gap-4">
            <div className="grid h-16 w-16 place-items-center overflow-hidden rounded-xl border border-border bg-muted text-muted-foreground">
              {(() => {
                const logoSrc = resolveAssetUrl(c.logoDataUrl || c.logoUrl);
                if (!logoSrc || logoPreviewError) {
                  return <Building2 className="h-6 w-6" />;
                }
                return (
                  <img
                    src={logoSrc}
                    alt="Logo"
                    className="h-full w-full object-contain p-1"
                    onError={() => setLogoPreviewError(true)}
                  />
                );
              })()}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-accent">
              <Upload className="h-4 w-4" />
              Upload logo
              <input type="file" accept="image/*" className="hidden" onChange={(e) => onLogo(e.target.files?.[0] ?? null)} />
            </label>
          </div>
        </div>

        <div>
          <Label>Company stamp / seal</Label>
          <div className="mt-2 flex items-center gap-4">
            <div className="grid h-16 w-16 place-items-center overflow-hidden rounded-xl border border-dashed border-border bg-muted/60 text-muted-foreground">
              {(() => {
                const stampSrc = resolveAssetUrl(c.stampDataUrl || c.stampUrl);
                if (!stampSrc || stampPreviewError) {
                  return <Stamp className="h-6 w-6 text-muted-foreground/70" />;
                }
                return (
                  <img
                    src={stampSrc}
                    alt="Stamp"
                    className="h-full w-full object-contain p-1"
                    onError={() => setStampPreviewError(true)}
                  />
                );
              })()}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-accent">
              <Upload className="h-4 w-4" />
              Upload stamp
              <input type="file" accept="image/*" className="hidden" onChange={(e) => onStamp(e.target.files?.[0] ?? null)} />
            </label>
          </div>
        </div>

        <Field label="Company name" error={errors.name}>
          <Input value={c.name} onChange={(e) => set("name", e.target.value)} placeholder="OFC360, Inc." />
        </Field>
        <Field label="Industry" error={errors.industry}>
          <Select value={c.industry} onValueChange={(v) => set("industry", v)}>
            <SelectTrigger><SelectValue placeholder="Select industry" /></SelectTrigger>
            <SelectContent>{INDUSTRIES.map((i) => <SelectItem key={i} value={i}>{i}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="Company size" error={errors.size}>
          <Select value={c.size} onValueChange={(v) => set("size", v)}>
            <SelectTrigger><SelectValue placeholder="Number of employees" /></SelectTrigger>
            <SelectContent>{SIZES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="Website"><Input value={c.website ?? ""} onChange={(e) => set("website", e.target.value)} placeholder="https://ofc360.com" /></Field>
        <Field label="Company email" error={errors.email}>
          <Input type="email" value={c.email ?? ""} onChange={(e) => set("email", e.target.value)} placeholder="hello@ofc360.com" />
        </Field>
        <Field label="Company phone"><Input value={c.phone ?? ""} onChange={(e) => set("phone", e.target.value)} placeholder="+1 555 0100" /></Field>
        <div className="sm:col-span-2">
          <Field label="Address"><Textarea rows={2} value={c.address ?? ""} onChange={(e) => set("address", e.target.value)} placeholder="Street, building, suite" /></Field>
        </div>
        <Field label="City"><Input value={c.city ?? ""} onChange={(e) => set("city", e.target.value)} /></Field>
        <Field label="State / Region"><Input value={c.state ?? ""} onChange={(e) => set("state", e.target.value)} /></Field>
        <Field label="Country" error={errors.country}>
          <CountrySelect
            value={c.country ?? ""}
            onChange={(countryName, countryOpt) => {
              set("country", countryName);
              const targetTz = countryOpt?.primaryTimezone || getDefaultTimezoneForCountry(countryName).id;
              if (targetTz) {
                set("timezone", targetTz);
              }
            }}
          />
        </Field>
        <Field label="Timezone">
          <TimezoneSelect
            value={c.timezone}
            country={c.country}
            onChange={(v) => set("timezone", v)}
          />
        </Field>
      </div>
    </StepCard>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

/* ---------------- Step 2: Admin Profile ---------------- */

function AdminProfileStep({
  initialData,
  onSaved,
  onNext,
  onBack,
}: {
  initialData?: { firstName?: string; lastName?: string; phone?: string; designation?: string } | null;
  onSaved?: (data: { firstName?: string; lastName?: string; phone?: string; designation?: string }) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const ws = useAurix();
  const nameParts = ws.user?.fullName?.trim().split(/\s+/) || [];
  const [firstName, setFirstName] = useState(initialData?.firstName || nameParts[0] || "");
  const [lastName, setLastName] = useState(initialData?.lastName || nameParts.slice(1).join(" ") || "");
  const [phone, setPhone] = useState(initialData?.phone || (ws.user?.phone || "").replace(/\D/g, ""));
  const [designation, setDesignation] = useState(initialData?.designation || "Company Owner");
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const hydratedFromUserRef = useRef(Boolean(initialData?.firstName || ws.user?.fullName || ws.user?.phone));

  useEffect(() => {
    if (initialData) {
      if (initialData.firstName) setFirstName((prev) => prev || initialData.firstName!);
      if (initialData.lastName) setLastName((prev) => prev || initialData.lastName!);
      if (initialData.phone) setPhone((prev) => prev || initialData.phone!);
      if (initialData.designation) setDesignation((prev) => prev === "Company Owner" ? initialData.designation! : prev);
    }
    if (hydratedFromUserRef.current || !ws.user) return;
    hydratedFromUserRef.current = true;
    const parts = ws.user.fullName?.trim().split(/\s+/) || [];
    if (parts[0]) setFirstName((prev) => prev || parts[0]);
    if (parts.length > 1) setLastName((prev) => prev || parts.slice(1).join(" "));
    const userPhone = ws.user.phone;
    if (userPhone) setPhone((prev) => prev || userPhone.replace(/\D/g, ""));
  }, [ws.user, initialData]);

  async function submit() {
    setSubmitError(null);
    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const cleanPhone = phone.replace(/\D/g, "");
    const trimmedDesignation = designation.trim() || "Company Owner";

    if (!trimmedFirst || !trimmedLast || !cleanPhone) {
      toast.error("First name, last name, and mobile number are required.");
      return;
    }
    if (cleanPhone.length < 10 || cleanPhone.length > 15) {
      toast.error("Please enter a valid 10–15 digit mobile number.");
      return;
    }

    setLoading(true);
    try {
      const adminPayload = {
        first_name: trimmedFirst,
        last_name: trimmedLast,
        mobile_number: cleanPhone,
        designation: trimmedDesignation,
      };
      await api.post("onboarding/admin-profile", adminPayload);
      const nextFullName = `${trimmedFirst} ${trimmedLast}`.trim();
      if (ws.user) {
        aurix.set({
          user: {
            ...ws.user,
            fullName: nextFullName,
            phone: cleanPhone,
          },
        });
      }
      onSaved?.({
        firstName: trimmedFirst,
        lastName: trimmedLast,
        phone: cleanPhone,
        designation: trimmedDesignation,
      });
      onNext();
    } catch (err: any) {
      const msg = err?.message || "Failed to save admin profile. Please try again.";
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <StepCard
      title="Create your Admin Profile"
      description="Tell us about yourself. You will be the primary administrator for this workspace."
      icon={UserCog}
      footer={
        <>
          <Button variant="ghost" onClick={onBack} disabled={loading}>
            <ChevronLeft className="mr-2 h-4 w-4" /> Back
          </Button>
          <Button onClick={submit} disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Continue
            {!loading ? <ArrowRight className="ml-2 h-4 w-4" /> : null}
          </Button>
        </>
      }
    >
      {submitError ? (
        <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {submitError}
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Field label="First name">
          <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="First Name" />
        </Field>
        <Field label="Last name">
          <Input value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="Last Name" />
        </Field>
        <Field label="Mobile number">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Enter mobile number" />
        </Field>
        <Field label="Designation">
          <Input value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="Company Owner" />
        </Field>
      </div>
    </StepCard>
  );
}

/* ---------------- Step 3: HR Settings ---------------- */

function HRSettingsStep({
  initialData,
  onSaved,
  onNext,
  onBack,
}: {
  initialData?: {
    workingDays?: string[];
    weekStart?: string;
    defaultShift?: string;
    timeFormat?: string;
    dateFormat?: string;
    financialYear?: string;
    leaveTemplate?: string;
  } | null;
  onSaved?: (data: {
    workingDays?: string[];
    weekStart?: string;
    defaultShift?: string;
    timeFormat?: string;
    dateFormat?: string;
    financialYear?: string;
    leaveTemplate?: string;
  }) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const [workingDays, setWorkingDays] = useState<string[]>(
    initialData?.workingDays ?? ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
  );
  const [weekStart, setWeekStart] = useState(initialData?.weekStart || "Monday");
  const [defaultShift, setDefaultShift] = useState(initialData?.defaultShift || "General Shift");
  const [timeFormat, setTimeFormat] = useState(initialData?.timeFormat || "12h");
  const [dateFormat, setDateFormat] = useState(initialData?.dateFormat || "YYYY-MM-DD");
  const [financialYear, setFinancialYear] = useState(initialData?.financialYear || "2026-2027");
  const [leaveTemplate, setLeaveTemplate] = useState(
    initialData?.leaveTemplate || "Standard Template",
  );
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  function toggleDay(d: string) {
    setWorkingDays((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]));
  }

  async function submit() {
    setSubmitError(null);
    setLoading(true);
    try {
      const hrSettings = {
        working_days: workingDays,
        week_start_day: weekStart,
        default_shift: defaultShift,
        time_format: timeFormat,
        date_format: dateFormat,
        financial_year: financialYear,
        leave_policy_template: leaveTemplate,
      };
      await api.post("onboarding/hr-settings", hrSettings);
      onSaved?.({
        workingDays,
        weekStart,
        defaultShift,
        timeFormat,
        dateFormat,
        financialYear,
        leaveTemplate,
      });
      onNext();
    } catch (err: any) {
      const errField = err?.data?.field ? `${err.data.field}: ` : "";
      const msg = `${errField}${err?.message || "Failed to save HR settings. Please try again."}`;
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <StepCard
      title="Configure HR Settings"
      description="Define the default work week, shifts, and policy configurations for your workspace."
      icon={UserCog}
      footer={
        <>
          <Button variant="ghost" onClick={onBack} disabled={loading}>
            <ChevronLeft className="mr-2 h-4 w-4" /> Back
          </Button>
          <Button onClick={submit} disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Continue
            {!loading ? <ArrowRight className="ml-2 h-4 w-4" /> : null}
          </Button>
        </>
      }
    >
      {submitError ? (
        <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {submitError}
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label className="mb-2 block">Working Days</Label>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((d) => {
              const on = workingDays.includes(d);
              return (
                <button
                  type="button"
                  key={d}
                  onClick={() => toggleDay(d)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                    on
                      ? "border-transparent bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>

        <Field label="Week Start Day">
          <Select value={weekStart} onValueChange={setWeekStart}>
            <SelectTrigger><SelectValue placeholder="Select day" /></SelectTrigger>
            <SelectContent>
              {WEEKDAYS.map((d) => (
                <SelectItem key={d} value={d}>{d}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Default Shift Name">
          <Input value={defaultShift} onChange={(e) => setDefaultShift(e.target.value)} placeholder="General Shift" />
        </Field>

        <Field label="Time Format">
          <Select value={timeFormat} onValueChange={setTimeFormat}>
            <SelectTrigger><SelectValue placeholder="Select format" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="12h">12-Hour (AM/PM)</SelectItem>
              <SelectItem value="24h">24-Hour</SelectItem>
            </SelectContent>
          </Select>
        </Field>

        <Field label="Date Format">
          <Select value={dateFormat} onValueChange={setDateFormat}>
            <SelectTrigger><SelectValue placeholder="Select format" /></SelectTrigger>
            <SelectContent>
              {["YYYY-MM-DD", "DD-MM-YYYY", "MM-DD-YYYY"].map((f) => (
                <SelectItem key={f} value={f}>{f}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Financial Year">
          <Input value={financialYear} onChange={(e) => setFinancialYear(e.target.value)} placeholder="2026-2027" />
        </Field>

        <Field label="Leave Policy Template">
          <Select value={leaveTemplate} onValueChange={setLeaveTemplate}>
            <SelectTrigger><SelectValue placeholder="Select template" /></SelectTrigger>
            <SelectContent>
              {["Standard Template", "Startup Policy", "Flexible Leave"].map((t) => (
                <SelectItem key={t} value={t}>{t}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
    </StepCard>
  );
}

/* ---------------- Step 4: Departments & Designations ---------------- */

interface DeptItem {
  department_code: string;
  department_name: string;
  description: string;
}

function DepartmentsDesignationsStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const [depts, setDepts] = useState<DeptItem[]>([
    { department_code: "MGMT_10", department_name: "Management", description: "Leadership & Admin" },
    { department_code: "ENG_11", department_name: "Engineering", description: "Product Development" },
    { department_code: "HR_12", department_name: "Human Resources", description: "People Ops & Recruiting" },
    { department_code: "SLS_13", department_name: "Sales & Marketing", description: "Sales & Marketing Team" }
  ]);
  const [designations, setDesignations] = useState<string[]>([
    "Company Owner", "HR Manager", "Engineering Manager", "Software Engineer", "Sales Executive"
  ]);

  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");
  const [deptDesc, setDeptDesc] = useState("");

  const [desigName, setDesigName] = useState("");
  const [loading, setLoading] = useState(false);

  function addDept() {
    if (!deptName) { toast.error("Department name is required."); return; }
    const code = deptCode || deptName.substring(0, 3).toUpperCase() + "_" + (10 + depts.length);
    if (depts.some(d => d.department_code === code)) {
      toast.error("Department code must be unique.");
      return;
    }
    setDepts([...depts, { department_code: code, department_name: deptName, description: deptDesc || `Department for ${deptName}` }]);
    setDeptName(""); setDeptCode(""); setDeptDesc("");
  }

  function removeDept(code: string) {
    if (code === "MGMT_10") {
      toast.error("Management department cannot be removed.");
      return;
    }
    setDepts(depts.filter(d => d.department_code !== code));
  }

  function addDesignation() {
    if (!desigName) { toast.error("Designation name is required."); return; }
    if (designations.includes(desigName)) {
      toast.error("Designation already exists.");
      return;
    }
    setDesignations([...designations, desigName]);
    setDesigName("");
  }

  function removeDesignation(name: string) {
    if (name === "Company Owner") {
      toast.error("Company Owner designation cannot be removed.");
      return;
    }
    setDesignations(designations.filter(d => d !== name));
  }

  async function submit() {
    setLoading(true);
    try {
      await api.post("onboarding/departments", { departments: depts });
      await api.post("onboarding/designations", { designations });
      onNext();
    } catch (err: any) {
      toast.error(err.message || "Failed to save departments and designations.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <StepCard
      title="Define Departments & Designations"
      description="Create structures and job titles for your workspace."
      icon={Building2}
      footer={
        <>
          <Button variant="ghost" onClick={onBack} disabled={loading}>
            <ChevronLeft className="mr-2 h-4 w-4" /> Back
          </Button>
          <Button onClick={submit} disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Continue
            {!loading ? <ArrowRight className="ml-2 h-4 w-4" /> : null}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
        {/* Departments Panel */}
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            Departments
          </h3>
          <div className="space-y-3 rounded-xl border p-4 bg-muted/10">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Dept Name">
                <Input value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="Engineering" />
              </Field>
              <Field label="Code (Optional)">
                <Input value={deptCode} onChange={(e) => setDeptCode(e.target.value)} placeholder="ENG" />
              </Field>
            </div>
            <Field label="Description">
              <Input value={deptDesc} onChange={(e) => setDeptDesc(e.target.value)} placeholder="Software and Product development" />
            </Field>
            <Button onClick={addDept} variant="outline" className="w-full">
              <Plus className="mr-2 h-4 w-4" /> Add Department
            </Button>
          </div>

          <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
            {depts.map((d) => (
              <div key={d.department_code} className="flex items-center justify-between p-3 rounded-lg border bg-card/40">
                <div>
                  <div className="font-medium text-sm">{d.department_name} <span className="text-xs text-muted-foreground font-normal">({d.department_code})</span></div>
                  <div className="text-xs text-muted-foreground">{d.description}</div>
                </div>
                <button onClick={() => removeDept(d.department_code)} className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Designations Panel */}
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            Designations
          </h3>
          <div className="space-y-3 rounded-xl border p-4 bg-muted/10">
            <Field label="Designation Title">
              <Input value={desigName} onChange={(e) => setDesigName(e.target.value)} placeholder="Senior Software Engineer" />
            </Field>
            <Button onClick={addDesignation} variant="outline" className="w-full">
              <Plus className="mr-2 h-4 w-4" /> Add Designation
            </Button>
          </div>

          <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
            {designations.map((des) => (
              <div key={des} className="flex items-center justify-between p-3 rounded-lg border bg-card/40">
                <span className="font-medium text-sm">{des}</span>
                <button onClick={() => removeDesignation(des)} className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </StepCard>
  );
}

/* ---------------- Step 5: Invite Employees ---------------- */

function InviteEmployeesStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const ws = useAurix();
  const [activeTab, setActiveTab] = useState<"employees" | "managers" | "hr">("employees");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await syncDeptsAndDesignations(ws);
      await syncInvites(ws);
      onNext();
    } catch (err: any) {
      toast.error(err.message || "Failed to save invites. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <StepCard
      title="Invite your Team"
      description="Add employees, managers, and HR team members to your workspace."
      icon={UserPlus}
      footer={
        <>
          <Button variant="ghost" onClick={onBack} disabled={saving}>
            <ChevronLeft className="mr-2 h-4 w-4" /> Back
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={save} disabled={saving}>Skip for now</Button>
            <Button onClick={save} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Continue
              {!saving ? <ArrowRight className="ml-2 h-4 w-4" /> : null}
            </Button>
          </div>
        </>
      }
    >
      <div className="mb-6 inline-flex rounded-lg border border-border bg-muted/40 p-1 w-full sm:w-auto">
        {(["employees", "managers", "hr"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setActiveTab(t)}
            className={`flex-1 sm:flex-initial rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
              activeTab === t
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t === "employees" ? "Employees" : t === "managers" ? "Managers" : "HR Team"}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.15 }}
        >
          {activeTab === "employees" ? <EmployeesSection /> : null}
          {activeTab === "managers" ? <ManagersSection /> : null}
          {activeTab === "hr" ? <HRSection /> : null}
        </motion.div>
      </AnimatePresence>
    </StepCard>
  );
}

function HRSection() {
  const ws = useAurix();
  const hrs = ws.hrs;
  const [draft, setDraft] = useState<HR>(blankHr());
  const [editing, setEditing] = useState<string | null>(null);

  function blankHr(): HR { return { id: uid("hr"), fullName: "", email: "", phone: "", department: "", designation: "" }; }

  function add() {
    if (!draft.fullName || !draft.email) { toast.error("HR name and email required"); return; }
    let updated: HR[];
    if (editing) updated = hrs.map((h) => (h.id === editing ? draft : h));
    else updated = [...hrs, draft];
    aurix.set({ hrs: updated });
    setDraft(blankHr()); setEditing(null);
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Field label="Full name"><Input value={draft.fullName} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} /></Field>
        <Field label="Work email"><Input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></Field>
        <Field label="Phone"><Input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></Field>
        <Field label="Department"><Input value={draft.department} onChange={(e) => setDraft({ ...draft, department: e.target.value })} placeholder="People Ops" /></Field>
        <div className="sm:col-span-2">
          <Field label="Designation"><Input value={draft.designation} onChange={(e) => setDraft({ ...draft, designation: e.target.value })} placeholder="HR Business Partner" /></Field>
        </div>
        <div className="sm:col-span-2 flex justify-end">
          <Button onClick={add} variant="outline"><Plus className="mr-2 h-4 w-4" />{editing ? "Save changes" : "Add HR"}</Button>
        </div>
      </div>

      {hrs.length ? (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th className="px-4 py-2.5">Name</th><th className="px-4 py-2.5">Email</th><th className="px-4 py-2.5">Department</th><th className="px-4 py-2.5">Designation</th><th className="px-4 py-2.5"></th></tr>
            </thead>
            <tbody>
              {hrs.map((h) => (
                <tr key={h.id} className="border-t border-border">
                  <td className="px-4 py-2.5 font-medium">{h.fullName}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{h.email}</td>
                  <td className="px-4 py-2.5">{h.department || "—"}</td>
                  <td className="px-4 py-2.5">{h.designation || "—"}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button onClick={() => { setDraft(h); setEditing(h.id); }} className="mr-1 rounded p-1.5 text-muted-foreground hover:bg-accent"><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => aurix.set({ hrs: hrs.filter((x) => x.id !== h.id) })} className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyHint text="No HRs yet. Add at least one to manage employees." />
      )}
    </div>
  );
}

function EmployeesSection() {
  const ws = useAurix();
  const employees = ws.employees;
  const [tab, setTab] = useState<"manual" | "import">("manual");
  const [draft, setDraft] = useState<Employee>(blankEmp());
  const [editing, setEditing] = useState<string | null>(null);
  const [preview, setPreview] = useState<Employee[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  function blankEmp(): Employee {
    return { id: uid("emp"), employeeId: "", fullName: "", email: "", phone: "", department: "", designation: "", joiningDate: "", managerName: "", shift: "General" };
  }

  function add() {
    if (!draft.fullName || !draft.email) { toast.error("Name and email required"); return; }
    let updated: Employee[];
    if (editing) updated = employees.map((e) => (e.id === editing ? draft : e));
    else updated = [...employees, draft];
    aurix.set({ employees: updated });
    setDraft(blankEmp()); setEditing(null);
  }

  function onFile(file: File) {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        const errs: string[] = [];
        const rows: Employee[] = res.data.map((r, idx) => {
          const fullName = r["Full Name"] || r["full_name"] || r["name"] || "";
          const email = r["Email"] || r["email"] || "";
          if (!fullName || !email) errs.push(`Row ${idx + 2}: missing name or email`);
          return {
            id: uid("emp"),
            employeeId: r["Employee ID"] || r["employee_id"] || "",
            fullName, email,
            phone: r["Phone Number"] || r["phone"] || "",
            department: r["Department"] || "",
            designation: r["Designation"] || "",
            joiningDate: r["Joining Date"] || "",
            managerName: r["Manager Name"] || "",
            shift: r["Shift"] || "General",
          };
        });
        setPreview(rows); setErrors(errs);
      },
    });
  }

  function confirmImport() {
    if (!preview) return;
    aurix.set({ employees: [...employees, ...preview] });
    toast.success(`${preview.length} employees imported`, { description: errors.length ? `${errors.length} rows had warnings` : undefined });
    setPreview(null); setErrors([]);
  }

  return (
    <div className="space-y-6">
      <div className="inline-flex rounded-lg border border-border bg-muted/40 p-1">
        {(["manual", "import"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${tab === t ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
            {t === "manual" ? "Manual entry" : "CSV / Excel import"}
          </button>
        ))}
      </div>

      {tab === "manual" ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <Field label="Employee ID"><Input value={draft.employeeId} onChange={(e) => setDraft({ ...draft, employeeId: e.target.value })} placeholder="EMP-001" /></Field>
          <Field label="Full name"><Input value={draft.fullName} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} /></Field>
          <Field label="Email"><Input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></Field>
          <Field label="Phone"><Input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></Field>
          <Field label="Department"><Input value={draft.department} onChange={(e) => setDraft({ ...draft, department: e.target.value })} /></Field>
          <Field label="Designation"><Input value={draft.designation} onChange={(e) => setDraft({ ...draft, designation: e.target.value })} /></Field>
          <Field label="Joining date"><Input type="date" value={draft.joiningDate} onChange={(e) => setDraft({ ...draft, joiningDate: e.target.value })} /></Field>
          <Field label="Shift">
            <Select value={draft.shift} onValueChange={(v) => setDraft({ ...draft, shift: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{["General", "Morning", "Evening", "Night"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <div className="flex items-end"><Button onClick={add} variant="outline" className="w-full"><Plus className="mr-2 h-4 w-4" />{editing ? "Save" : "Add employee"}</Button></div>
        </div>
      ) : (
        <div>
          <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-muted/20 px-6 py-10 text-center transition-colors hover:bg-muted/40">
            <Upload className="mb-3 h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium">Drop a CSV file here or click to browse</p>
            <p className="mt-1 text-xs text-muted-foreground">Columns: Employee ID, Full Name, Email, Phone Number, Department, Designation, Joining Date, Manager Name, Shift</p>
            <input type="file" accept=".csv,.xlsx" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>

          {preview ? (
            <div className="mt-5 rounded-xl border border-border">
              <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
                <div className="text-sm">
                  <span className="font-medium">{preview.length} rows ready</span>{" "}
                  {errors.length ? <span className="text-destructive">· {errors.length} warnings</span> : null}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => { setPreview(null); setErrors([]); }}>Cancel</Button>
                  <Button size="sm" onClick={confirmImport}>Import all</Button>
                </div>
              </div>
              <div className="max-h-64 overflow-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr><th className="px-3 py-2">ID</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Email</th><th className="px-3 py-2">Dept</th></tr>
                  </thead>
                  <tbody>
                    {preview.slice(0, 50).map((e) => (
                      <tr key={e.id} className="border-t border-border">
                        <td className="px-3 py-1.5">{e.employeeId || "—"}</td>
                        <td className="px-3 py-1.5">{e.fullName}</td>
                        <td className="px-3 py-1.5 text-muted-foreground">{e.email}</td>
                        <td className="px-3 py-1.5">{e.department}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {errors.length ? (
                <div className="border-t border-border bg-destructive/5 px-4 py-2 text-xs text-destructive">
                  {errors.slice(0, 5).join(" · ")}{errors.length > 5 ? ` · +${errors.length - 5} more` : ""}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      {employees.length ? (
        <div className="overflow-hidden rounded-xl border border-border">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <h3 className="text-sm font-medium">{employees.length} employees added</h3>
          </div>
          <div className="max-h-72 overflow-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr><th className="px-4 py-2">ID</th><th className="px-4 py-2">Name</th><th className="px-4 py-2">Email</th><th className="px-4 py-2">Dept</th><th className="px-4 py-2">Shift</th><th></th></tr>
              </thead>
              <tbody>
                {employees.map((e) => (
                  <tr key={e.id} className="border-t border-border">
                    <td className="px-4 py-2">{e.employeeId || "—"}</td>
                    <td className="px-4 py-2 font-medium">{e.fullName}</td>
                    <td className="px-4 py-2 text-muted-foreground">{e.email}</td>
                    <td className="px-4 py-2">{e.department || "—"}</td>
                    <td className="px-4 py-2">{e.shift}</td>
                    <td className="px-4 py-2 text-right">
                      <button onClick={() => { setDraft(e); setEditing(e.id); setTab("manual"); }} className="mr-1 rounded p-1.5 text-muted-foreground hover:bg-accent"><Pencil className="h-4 w-4" /></button>
                      <button onClick={() => aurix.set({ employees: employees.filter((x) => x.id !== e.id) })} className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ManagersSection() {
  const ws = useAurix();
  const managers = ws.managers;
  const [draft, setDraft] = useState<Manager>(blank());
  const [editing, setEditing] = useState<string | null>(null);

  function blank(): Manager {
    return { id: uid("mgr"), fullName: "", email: "", phone: "", department: "", designation: "", team: [], shiftStart: "09:00", shiftEnd: "18:00", workingDays: ["Mon", "Tue", "Wed", "Thu", "Fri"] };
  }

  function add() {
    if (!draft.fullName || !draft.email) { toast.error("Manager name and email required"); return; }
    let updated: Manager[];
    if (editing) updated = managers.map((m) => (m.id === editing ? draft : m));
    else updated = [...managers, draft];
    aurix.set({ managers: updated });
    setDraft(blank()); setEditing(null);
  }

  function toggleDay(d: string) {
    setDraft((p) => ({ ...p, workingDays: p.workingDays.includes(d) ? p.workingDays.filter((x) => x !== d) : [...p.workingDays, d] }));
  }
  function toggleEmp(id: string) {
    setDraft((p) => ({ ...p, team: p.team.includes(id) ? p.team.filter((x) => x !== id) : [...p.team, id] }));
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Field label="Manager name"><Input value={draft.fullName} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} /></Field>
        <Field label="Email"><Input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></Field>
        <Field label="Phone"><Input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></Field>
        <Field label="Department"><Input value={draft.department} onChange={(e) => setDraft({ ...draft, department: e.target.value })} /></Field>
        <Field label="Designation"><Input value={draft.designation} onChange={(e) => setDraft({ ...draft, designation: e.target.value })} placeholder="Engineering Manager" /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Shift start"><Input type="time" value={draft.shiftStart} onChange={(e) => setDraft({ ...draft, shiftStart: e.target.value })} /></Field>
          <Field label="Shift end"><Input type="time" value={draft.shiftEnd} onChange={(e) => setDraft({ ...draft, shiftEnd: e.target.value })} /></Field>
        </div>

        <div className="sm:col-span-2">
          <Label className="mb-2 block">Working days</Label>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d) => {
              const on = draft.workingDays.includes(d);
              return (
                <button type="button" key={d} onClick={() => toggleDay(d)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${on ? "border-transparent bg-foreground text-background" : "border-border bg-background text-muted-foreground hover:text-foreground"}`}>
                  {d}
                </button>
              );
            })}
          </div>
        </div>

        <div className="sm:col-span-2">
          <Label className="mb-2 block">Assign team members</Label>
          {ws.employees.length === 0 ? (
            <EmptyHint text="No employees yet. You can assign managers later from the dashboard." />
          ) : (
            <div className="max-h-44 overflow-auto rounded-xl border border-border p-2">
              {ws.employees.map((e) => (
                <label key={e.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-accent">
                  <Checkbox checked={draft.team.includes(e.id)} onCheckedChange={() => toggleEmp(e.id)} />
                  <span className="text-sm font-medium">{e.fullName}</span>
                  <span className="text-xs text-muted-foreground">{e.department || "—"}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="sm:col-span-2 flex justify-end">
          <Button onClick={add} variant="outline"><Plus className="mr-2 h-4 w-4" />{editing ? "Save changes" : "Add manager"}</Button>
        </div>
      </div>

      {managers.length ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {managers.map((m) => (
            <div key={m.id} className="rounded-xl border border-border bg-card/40 p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-medium">{m.fullName}</div>
                  <div className="text-xs text-muted-foreground">{m.designation || m.department}</div>
                </div>
                <div className="flex gap-1">
                  <button onClick={() => { setDraft(m); setEditing(m.id); }} className="rounded p-1.5 text-muted-foreground hover:bg-accent"><Pencil className="h-4 w-4" /></button>
                  <button onClick={() => aurix.set({ managers: managers.filter((x) => x.id !== m.id) })} className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge variant="secondary">{m.team.length} reports</Badge>
                <Badge variant="outline">{m.shiftStart}–{m.shiftEnd}</Badge>
                <Badge variant="outline">{m.workingDays.length} days/wk</Badge>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ---------------- Step 6: Review & Launch ---------------- */

function ReviewStep({
  hrSummary,
  onBack,
  onFinish,
  onEdit,
  loading,
}: {
  hrSummary?: {
    weekStart?: string;
    defaultShift?: string;
    timeFormat?: string;
    financialYear?: string;
    leaveTemplate?: string;
  } | null;
  onBack: () => void;
  onFinish: () => void;
  onEdit: (i: number) => void;
  loading?: boolean;
}) {
  const ws = useAurix();
  const c = ws.company;
  return (
    <StepCard title="Review your workspace" description="Verify everything looks right before launching." icon={CheckCircle2}
      footer={<><Button variant="ghost" onClick={onBack} disabled={loading}><ChevronLeft className="mr-2 h-4 w-4" />Back</Button><Button onClick={onFinish} disabled={loading}>{loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Confirm & launch{!loading ? <ArrowRight className="ml-2 h-4 w-4" /> : null}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <ReviewCard title="Company" onEdit={() => onEdit(0)}>
          <ReviewLine label="Name" value={c?.name} />
          <ReviewLine label="Industry" value={c?.industry} />
          <ReviewLine label="Size" value={c?.size} />
          <ReviewLine label="Email" value={c?.email} />
          <ReviewLine label="Phone" value={c?.phone} />
          <ReviewLine label="Location" value={[c?.city, c?.state, c?.country].filter(Boolean).join(", ")} />
          <ReviewLine label="Branding Assets" value={[c?.logoUrl || c?.logoDataUrl ? "Logo" : null, c?.stampUrl || c?.stampDataUrl ? "Stamp" : null].filter(Boolean).join(" & ") || "Not uploaded"} />
        </ReviewCard>
        <ReviewCard title="Admin Profile" onEdit={() => onEdit(1)}>
          <ReviewLine label="Name" value={ws.user?.fullName} />
          <ReviewLine label="Phone" value={ws.user?.phone} />
          <ReviewLine label="Role" value={ws.user?.role} />
        </ReviewCard>
        <ReviewCard title="HR Settings" onEdit={() => onEdit(2)}>
          <ReviewLine label="Week Start" value={hrSummary?.weekStart} />
          <ReviewLine label="Shift" value={hrSummary?.defaultShift} />
          <ReviewLine label="Time Format" value={hrSummary?.timeFormat} />
          <ReviewLine label="Financial Year" value={hrSummary?.financialYear} />
        </ReviewCard>
        <ReviewCard title="Departments & Designations" onEdit={() => onEdit(3)}>
          <ReviewLine label="Status" value="Configured" />
        </ReviewCard>
      </div>
    </StepCard>
  );
}

function ReviewCard({ title, children, onEdit }: { title: string; children: React.ReactNode; onEdit: () => void }) {
  return (
    <div className="rounded-xl border border-border bg-card/40 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-medium">{title}</h3>
        <button onClick={onEdit} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <Pencil className="h-3 w-3" />Edit
        </button>
      </div>
      <dl className="space-y-1.5 text-sm">{children}</dl>
    </div>
  );
}
function ReviewLine({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate text-right font-medium">{value || "—"}</dd>
    </div>
  );
}
function EmptyHint({ text }: { text: string }) {
  return <p className="mt-4 rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3 text-center text-xs text-muted-foreground">{text}</p>;
}

/* ---------------- Step 6: Success ---------------- */

function SuccessStep() {
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-xl rounded-2xl border bg-card/70 p-10 text-center shadow-elegant backdrop-blur-xl" style={{ borderColor: "var(--glass-border)" }}>
      <motion.div initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 14 }}
        className="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-2xl text-brand-foreground shadow-glow" style={{ background: "var(--gradient-brand)" }}>
        <CheckCircle2 className="h-8 w-8" />
      </motion.div>
      <h2 className="font-display text-2xl font-semibold tracking-tight">Your OFC360 workspace is ready</h2>
      <p className="mt-2 text-sm text-muted-foreground">Everything is set up. Jump into the dashboard or invite the rest of your team.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button onClick={() => navigate({ to: "/dashboard", replace: true })}>Go to dashboard</Button>
        <Button variant="outline" onClick={() => navigate({ to: "/dashboard/hr" as any, replace: true })}>Invite team members</Button>
      </div>
    </div>
  );
}


export default OnboardingPage;
