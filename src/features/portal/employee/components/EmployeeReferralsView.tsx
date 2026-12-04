import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Gift,
  Link2,
  Loader2,
  MapPin,
  Send,
  UserPlus,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/aurix/DashboardShell";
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { getErrorMessage } from "@/api/utils";
import { sanitizePublicUrl } from "@/lib/publicUrl";
import { recruitmentApi } from "@/services/recruitmentApi";
import type {
  EmployeeReferralLinkInfo,
  EmployeeReferralRecord,
} from "@/features/admin/recruitment/types";

interface ReferralJobCard {
  id: string;
  title: string;
  category?: string | null;
  department: string;
  location: string;
  work_mode?: string | null;
  employment_type?: string | null;
  currency?: string | null;
  referral_bonus_amount?: number | null;
  referral_deadline?: string | null;
  referral_eligibility?: string | null;
  referral_instructions?: string | null;
}

function referralStatusBadgeClass(status: string): string {
  const norm = status.toUpperCase();
  if (norm === "HIRED" || norm === "PAID" || norm === "APPROVED") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-500";
  }
  if (norm === "SHORTLISTED") {
    return "border-sky-500/30 bg-sky-500/10 text-sky-500";
  }
  if (norm === "REJECTED" || norm === "VOIDED") {
    return "border-destructive/30 bg-destructive/10 text-destructive";
  }
  return "border-amber-500/30 bg-amber-500/10 text-amber-500";
}

export function EmployeeReferralsView() {
  const [jobs, setJobs] = useState<ReferralJobCard[]>([]);
  const [referrals, setReferrals] = useState<EmployeeReferralRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [generatedLinks, setGeneratedLinks] = useState<Record<string, EmployeeReferralLinkInfo>>({});
  const [copiedJobId, setCopiedJobId] = useState<string | null>(null);
  const [loadingLinkJobId, setLoadingLinkJobId] = useState<string | null>(null);

  // Direct referral modal state
  const [activeJob, setActiveJob] = useState<ReferralJobCard | null>(null);
  const [candidateName, setCandidateName] = useState("");
  const [candidateEmail, setCandidateEmail] = useState("");
  const [candidatePhone, setCandidatePhone] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadPortalData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [jobsRes, myRefsRes] = await Promise.all([
        recruitmentApi.getReferralJobs(),
        recruitmentApi.getMyReferrals({ page: 1, limit: 100 }),
      ]);
      setJobs(Array.isArray(jobsRes) ? (jobsRes as ReferralJobCard[]) : []);
      const refObj = myRefsRes as { items?: EmployeeReferralRecord[] } | EmployeeReferralRecord[] | undefined;
      if (Array.isArray(refObj)) {
        setReferrals(refObj);
      } else if (refObj && Array.isArray(refObj.items)) {
        setReferrals(refObj.items);
      } else {
        setReferrals([]);
      }
    } catch (err) {
      setLoadError(getErrorMessage(err, "Failed to load Employee Referral Portal."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPortalData();
  }, [loadPortalData]);

  const handleGetAndCopyReferralLink = async (job: ReferralJobCard) => {
    setLoadingLinkJobId(job.id);
    try {
      const info =
        generatedLinks[job.id] ??
        ((await recruitmentApi.getMyReferralLink(job.id)) as EmployeeReferralLinkInfo);
      setGeneratedLinks((prev) => ({ ...prev, [job.id]: info }));
      const safeUrl = sanitizePublicUrl(info.referral_url);
      if (typeof navigator !== "undefined" && navigator.clipboard && safeUrl) {
        await navigator.clipboard.writeText(safeUrl);
        setCopiedJobId(job.id);
        toast.success(`Referral link for ${job.title} copied!`);
        setTimeout(() => setCopiedJobId(null), 2000);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Unable to generate referral link."));
    } finally {
      setLoadingLinkJobId(null);
    }
  };

  const handleOpenReferDialog = (job: ReferralJobCard) => {
    setActiveJob(job);
    setCandidateName("");
    setCandidateEmail("");
    setCandidatePhone("");
    setNotes("");
    setSubmitError(null);
  };

  const handleSubmitReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeJob || submitting) return;

    if (!candidateName.trim()) {
      setSubmitError("Candidate full name is required.");
      return;
    }
    if (!candidateEmail.trim()) {
      setSubmitError("Candidate email is required.");
      return;
    }
    if (!candidatePhone.trim() || candidatePhone.replace(/\D/g, "").length < 7) {
      setSubmitError("Please enter a valid candidate phone number.");
      return;
    }

    setSubmitError(null);
    setSubmitting(true);
    try {
      await recruitmentApi.submitEmployeeReferral({
        job_id: activeJob.id,
        candidate_name: candidateName.trim(),
        candidate_email: candidateEmail.trim(),
        candidate_phone: candidatePhone.trim(),
        notes: notes.trim() || undefined,
      });
      toast.success("Candidate referred successfully!");
      setActiveJob(null);
      await loadPortalData();
    } catch (err) {
      const msg = getErrorMessage(err, "Failed to submit referral.");
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const hiredCount = referrals.filter((r) => r.status.toUpperCase() === "HIRED").length;
  const approvedBonusCount = referrals.filter((r) =>
    ["APPROVED", "PAID"].includes(String(r.reward_status || "").toUpperCase()),
  ).length;

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Employee Referral Portal"
        description="Share your personal referral link or refer candidates directly to open positions and track your referral bonuses."
      />

      {/* Real KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Open Referral Jobs</div>
          <div className="mt-1.5 text-2xl font-semibold text-foreground">{jobs.length}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">My Submitted Referrals</div>
          <div className="mt-1.5 text-2xl font-semibold text-foreground">{referrals.length}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Hired Referrals</div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-500">{hiredCount}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Bonuses Eligible / Paid</div>
          <div className="mt-1.5 text-2xl font-semibold text-primary">{approvedBonusCount}</div>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {loadError}
          </span>
          <Button variant="outline" size="sm" onClick={() => void loadPortalData()}>
            Retry
          </Button>
        </div>
      )}

      {/* Open Referral Jobs */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-foreground">
            Open Positions Accepting Referrals
          </h2>
        </div>

        {loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-border bg-card py-12 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading referral opportunities...
          </div>
        ) : jobs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center space-y-2">
            <Gift className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">
              No referral-enabled jobs are currently open
            </p>
            <p className="text-xs text-muted-foreground">
              Check back soon when HR publishes new roles eligible for employee referrals.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {jobs.map((job) => {
              const linkInfo = generatedLinks[job.id];
              const isCopied = copiedJobId === job.id;
              return (
                <div
                  key={job.id}
                  className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 space-y-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-foreground">{job.title}</h3>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span>{job.department}</span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {job.location} {job.work_mode ? `(${job.work_mode})` : ""}
                          </span>
                        </div>
                      </div>
                      {job.referral_bonus_amount != null && job.referral_bonus_amount > 0 && (
                        <Badge className="shrink-0 bg-emerald-500/15 text-emerald-500 border-emerald-500/30">
                          Bonus: {job.currency || "INR"}{" "}
                          {Number(job.referral_bonus_amount).toLocaleString()}
                        </Badge>
                      )}
                    </div>

                    {job.referral_eligibility && (
                      <p className="text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">Eligibility:</span>{" "}
                        {job.referral_eligibility}
                      </p>
                    )}
                    {job.referral_deadline && (
                      <p className="text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">Referral Deadline:</span>{" "}
                        {new Date(job.referral_deadline).toLocaleDateString()}
                      </p>
                    )}
                    {job.referral_instructions && (
                      <p className="text-xs text-muted-foreground">{job.referral_instructions}</p>
                    )}

                    {linkInfo && (
                      <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 font-mono text-[11px] text-muted-foreground truncate">
                        {sanitizePublicUrl(linkInfo.referral_url)}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      disabled={loadingLinkJobId === job.id}
                      onClick={() => void handleGetAndCopyReferralLink(job)}
                    >
                      {loadingLinkJobId === job.id ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : isCopied ? (
                        <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Link2 className="mr-1.5 h-3.5 w-3.5" />
                      )}
                      {isCopied ? "Link Copied" : "Copy Referral Link"}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      className="flex-1"
                      onClick={() => handleOpenReferDialog(job)}
                    >
                      <UserPlus className="mr-1.5 h-3.5 w-3.5" />
                      Refer Candidate
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* My Referrals Tracker */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">My Referrals Status Tracker</h2>
        {referrals.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            <Users className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
            You have not submitted or attributed any candidate referrals yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="p-3.5">Candidate</th>
                  <th className="p-3.5">Position</th>
                  <th className="p-3.5">Hiring Stage</th>
                  <th className="p-3.5">Bonus Payout</th>
                  <th className="p-3.5">Referred On</th>
                </tr>
              </thead>
              <tbody>
                {referrals.map((r) => (
                  <tr key={r.id} className="border-b border-border/60 last:border-0">
                    <td className="p-3.5">
                      <div className="font-medium text-foreground">
                        {r.candidate_name || "Candidate"}
                      </div>
                      {r.candidate_email && (
                        <div className="text-xs text-muted-foreground">{r.candidate_email}</div>
                      )}
                    </td>
                    <td className="p-3.5 text-foreground">{r.job_title || "General Role"}</td>
                    <td className="p-3.5">
                      <Badge variant="outline" className={referralStatusBadgeClass(r.status)}>
                        {r.status}
                      </Badge>
                    </td>
                    <td className="p-3.5">
                      <div className="text-foreground">
                        {r.reward_amount ? Number(r.reward_amount).toLocaleString() : "—"}
                      </div>
                      {r.reward_status && (
                        <span className="text-[11px] text-muted-foreground">
                          {r.reward_status}
                          {r.bonus_eligible === false ? " (Ineligible)" : ""}
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 text-xs text-muted-foreground">
                      {r.created_at ? new Date(r.created_at).toLocaleDateString() : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Submit Referral Modal */}
      <Dialog open={Boolean(activeJob)} onOpenChange={(open) => !open && setActiveJob(null)}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-md rounded-2xl border border-border bg-card p-6 text-foreground">
          <DialogHeader>
            <DialogTitle>Refer a Candidate</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {activeJob
                ? `Refer someone for ${activeJob.title} (${activeJob.department}). Self-referrals and duplicate submissions are blocked by policy.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitReferral} className="space-y-4 pt-2">
            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs text-destructive"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="ref-cand-name">Candidate Full Name *</Label>
              <Input
                id="ref-cand-name"
                required
                value={candidateName}
                onChange={(e) => setCandidateName(e.target.value)}
                placeholder="Full name"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ref-cand-email">Candidate Email *</Label>
              <Input
                id="ref-cand-email"
                type="email"
                required
                value={candidateEmail}
                onChange={(e) => setCandidateEmail(e.target.value)}
                placeholder="candidate@example.com"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ref-cand-phone">Candidate Phone *</Label>
              <Input
                id="ref-cand-phone"
                type="tel"
                required
                value={candidatePhone}
                onChange={(e) => setCandidatePhone(e.target.value)}
                placeholder="+91 98765 43210"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ref-cand-notes">Endorsement Note (Optional)</Label>
              <Textarea
                id="ref-cand-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="How do you know this candidate and why are they a strong fit?"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setActiveJob(null)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  <>
                    <Send className="mr-1.5 h-3.5 w-3.5" />
                    Submit Referral
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default EmployeeReferralsView;
