import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode,
  Gift,
  Globe,
  Mail,
  MessageCircle,
  QrCode,
  Share2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { getJobApplicationUrl, getPublicAppUrl, sanitizePublicUrl } from "@/lib/publicUrl";
import {
  downloadQrCodePng,
  downloadQrCodeSvg,
  generateClientQrAssets,
} from "@/lib/qrDownload";
import { recruitmentApi } from "@/services/recruitmentApi";

interface JobPublishSuccessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId: string;
  jobTitle: string;
  publicUrl?: string | null;
  uniqueKey?: string | null;
  referralUrl?: string | null;
  referralCode?: string | null;
  initialQrDataUrl?: string | null;
  initialQrSvg?: string | null;
  showPublicUrl?: boolean;
  showReferral?: boolean;
  showQrCode?: boolean;
  onDone?: () => void;
}

export function JobPublishSuccessDialog({
  open,
  onOpenChange,
  jobId,
  jobTitle,
  publicUrl,
  uniqueKey,
  referralUrl,
  referralCode,
  initialQrDataUrl,
  initialQrSvg,
  showPublicUrl = true,
  showReferral = false,
  showQrCode = true,
  onDone,
}: JobPublishSuccessDialogProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string>("");
  const [resolvedReferralUrl, setResolvedReferralUrl] = useState<string>("");
  const [resolvedReferralCode, setResolvedReferralCode] = useState<string>("");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [qrSvg, setQrSvg] = useState<string>("");
  const [loadingQr, setLoadingQr] = useState(false);
  const [copiedKey, setCopiedKey] = useState<"public" | "referral" | null>(null);

  useEffect(() => {
    if (!open || !jobId) return;

    let cancelled = false;
    const loadAssets = async () => {
      setLoadingQr(showQrCode);
      const initialUrl = publicUrl
        ? sanitizePublicUrl(publicUrl)
        : uniqueKey
          ? getJobApplicationUrl(uniqueKey)
          : getJobApplicationUrl(jobId);

      let finalUrl = initialUrl;
      let finalReferralUrl = referralUrl ? sanitizePublicUrl(referralUrl) : "";
      let finalReferralCode = referralCode || "";
      let serverPng = initialQrDataUrl || "";
      let serverSvg = initialQrSvg || "";

      const [qrSettled, linkSettled, refSettled] = await Promise.allSettled([
        showQrCode && (!serverPng || !serverSvg)
          ? recruitmentApi.getJobQr(jobId)
          : Promise.resolve(null),
        showPublicUrl || showQrCode ? recruitmentApi.getSourcingLink(jobId) : Promise.resolve(null),
        showReferral && !finalReferralUrl
          ? recruitmentApi.getMyReferralLink(jobId)
          : Promise.resolve(null),
      ]);

      if (linkSettled.status === "fulfilled" && linkSettled.value && typeof linkSettled.value === "object") {
        const linkObj = linkSettled.value as Record<string, unknown>;
        const rawLinkUrl =
          typeof linkObj.apply_url === "string"
            ? linkObj.apply_url
            : typeof linkObj.url === "string"
              ? linkObj.url
              : "";
        if (rawLinkUrl) {
          finalUrl = sanitizePublicUrl(rawLinkUrl);
        } else if (typeof linkObj.unique_key === "string" && linkObj.unique_key.trim()) {
          finalUrl = getJobApplicationUrl(linkObj.unique_key.trim());
        }
      }

      if (refSettled.status === "fulfilled" && refSettled.value && typeof refSettled.value === "object") {
        const refObj = refSettled.value as Record<string, unknown>;
        if (typeof refObj.referral_code === "string" && refObj.referral_code.trim()) {
          finalReferralCode = refObj.referral_code.trim();
        }
        if (typeof refObj.referral_url === "string" && refObj.referral_url.trim()) {
          finalReferralUrl = sanitizePublicUrl(refObj.referral_url.trim());
        } else if (finalReferralCode) {
          finalReferralUrl = `${finalUrl}${finalUrl.includes("?") ? "&" : "?"}ref=${encodeURIComponent(finalReferralCode)}`;
        }
      }

      if (showReferral && !finalReferralUrl) {
        finalReferralUrl = finalReferralCode
          ? `${finalUrl}${finalUrl.includes("?") ? "&" : "?"}ref=${encodeURIComponent(finalReferralCode)}`
          : `${getPublicAppUrl()}/dashboard/employee/referrals?job=${encodeURIComponent(jobId)}`;
      }

      if (qrSettled.status === "fulfilled" && qrSettled.value && typeof qrSettled.value === "object") {
        const res = qrSettled.value as Record<string, unknown>;
        const serverApply =
          typeof res.apply_url === "string"
            ? sanitizePublicUrl(res.apply_url)
            : typeof res.url === "string"
              ? sanitizePublicUrl(res.url)
              : "";
        if (serverApply) finalUrl = serverApply;
        if (!serverPng && typeof res.qr_data_url === "string") serverPng = res.qr_data_url;
        if (!serverSvg && typeof res.qr_svg === "string") serverSvg = res.qr_svg;
        if (!serverPng && typeof res.objectUrl === "string") serverPng = res.objectUrl;
      }

      if (showQrCode && (!serverPng || !serverSvg)) {
        try {
          const qrTarget = showPublicUrl ? finalUrl : finalReferralUrl || finalUrl;
          const generated = await generateClientQrAssets(qrTarget);
          if (!serverPng) serverPng = generated.qrDataUrl;
          if (!serverSvg) serverSvg = generated.qrSvg;
        } catch {
          // Ignore client QR failure if DOM canvas unavailable in headless unit tests
        }
      }

      if (!cancelled) {
        setResolvedUrl(finalUrl);
        setResolvedReferralUrl(finalReferralUrl);
        setResolvedReferralCode(finalReferralCode);
        setQrDataUrl(serverPng);
        setQrSvg(serverSvg);
        setLoadingQr(false);
      }
    };

    void loadAssets();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    jobId,
    publicUrl,
    uniqueKey,
    referralUrl,
    referralCode,
    initialQrDataUrl,
    initialQrSvg,
    showPublicUrl,
    showReferral,
    showQrCode,
  ]);

  const effectiveUrl =
    resolvedUrl ||
    (publicUrl ? sanitizePublicUrl(publicUrl) : uniqueKey ? getJobApplicationUrl(uniqueKey) : getJobApplicationUrl(jobId));
  const effectiveReferralUrl =
    resolvedReferralUrl ||
    (referralUrl
      ? sanitizePublicUrl(referralUrl)
      : `${getPublicAppUrl()}/dashboard/employee/referrals?job=${encodeURIComponent(jobId)}`);
  const shareUrl = showPublicUrl ? effectiveUrl : showReferral ? effectiveReferralUrl : effectiveUrl;

  const handleCopy = async (value: string, key: "public" | "referral", successMessage: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(successMessage);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      toast.error("Failed to copy link.");
    }
  };

  const shareText = `We're hiring for ${jobTitle}! Apply online: ${shareUrl}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const linkedinUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`;
  const emailShareUrl = `mailto:?subject=${encodeURIComponent(`Job Opening: ${jobTitle}`)}&body=${encodeURIComponent(shareText)}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 text-foreground shadow-xl">
        <DialogHeader className="space-y-2 text-left">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-emerald-500">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-semibold">
                Job Published Successfully
              </DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                {jobTitle} is live and accepting candidate applications.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* Job summary card + Public URL & Referral URL */}
          <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-3">
            <div>
              <div className="text-xs font-medium text-muted-foreground">Job Title</div>
              <div className="mt-0.5 text-sm font-semibold text-foreground">{jobTitle}</div>
            </div>

            {showPublicUrl && (
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Globe className="h-3.5 w-3.5 text-primary" />
                  <span>Public Application Link</span>
                </div>
                <div className="mt-1 flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
                  <span className="flex-1 min-w-0 truncate font-mono text-xs text-foreground select-all">
                    {effectiveUrl}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 px-2.5 text-xs shrink-0"
                    onClick={() =>
                      void handleCopy(effectiveUrl, "public", "Public application link copied!")
                    }
                  >
                    {copiedKey === "public" ? (
                      <>
                        <Check className="mr-1 h-3 w-3 text-emerald-500" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="mr-1 h-3 w-3" />
                        Copy Link
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}

            {showReferral && (
              <div>
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Gift className="h-3.5 w-3.5 text-primary" />
                    <span>Employee Referral Link</span>
                  </span>
                  {resolvedReferralCode && (
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      Code: {resolvedReferralCode}
                    </Badge>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
                  <span className="flex-1 min-w-0 truncate font-mono text-xs text-foreground select-all">
                    {effectiveReferralUrl}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 px-2.5 text-xs shrink-0"
                    onClick={() =>
                      void handleCopy(
                        effectiveReferralUrl,
                        "referral",
                        "Referral link copied!",
                      )
                    }
                  >
                    {copiedKey === "referral" ? (
                      <>
                        <Check className="mr-1 h-3 w-3 text-emerald-500" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="mr-1 h-3 w-3" />
                        Copy Referral
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Scannable QR Code */}
          {showQrCode && (
            <div className="flex flex-col items-center rounded-xl border border-border bg-muted/20 p-5 text-center">
              {loadingQr ? (
                <div className="flex h-40 w-40 flex-col items-center justify-center gap-2">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  <span className="text-xs text-muted-foreground">Generating QR Code...</span>
                </div>
              ) : qrDataUrl ? (
                <div className="rounded-xl border border-border bg-white p-3 shadow-sm">
                  <img
                    src={qrDataUrl}
                    alt={`QR code for ${jobTitle} public application form`}
                    className="h-40 w-40 object-contain"
                  />
                </div>
              ) : (
                <div className="flex h-40 w-40 items-center justify-center rounded-xl border border-dashed border-border">
                  <QrCode className="h-10 w-10 text-muted-foreground" />
                </div>
              )}
              <p className="mt-2.5 text-xs text-muted-foreground">
                Candidates can scan this QR code with their mobile camera to apply directly.
              </p>

              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void downloadQrCodePng(shareUrl, `qr-${jobTitle}`, qrDataUrl);
                    toast.success("Downloaded QR code as PNG");
                  }}
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  Download QR Code as PNG
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void downloadQrCodeSvg(shareUrl, `qr-${jobTitle}`, qrSvg);
                    toast.success("Downloaded QR code as SVG");
                  }}
                >
                  <FileCode className="mr-1.5 h-3.5 w-3.5" />
                  Download QR Code as SVG
                </Button>
              </div>
            </div>
          )}

          {/* Share Actions */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Share2 className="h-3.5 w-3.5" />
              <span>Share Job Posting</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Button type="button" variant="outline" size="sm" asChild>
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                  Share via WhatsApp
                </a>
              </Button>
              <Button type="button" variant="outline" size="sm" asChild>
                <a href={linkedinUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="mr-1.5 h-3.5 w-3.5 text-sky-500" />
                  Share via LinkedIn
                </a>
              </Button>
              <Button type="button" variant="outline" size="sm" asChild>
                <a href={emailShareUrl}>
                  <Mail className="mr-1.5 h-3.5 w-3.5 text-amber-500" />
                  Share via Email
                </a>
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter className="mt-4 flex flex-col-reverse sm:flex-row sm:justify-between gap-2 border-t border-border pt-4">
          <Button type="button" variant="ghost" onClick={() => onDone?.()}>
            Back to Jobs
          </Button>
          <Button type="button" asChild>
            <a href={shareUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
              View Application Form
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
