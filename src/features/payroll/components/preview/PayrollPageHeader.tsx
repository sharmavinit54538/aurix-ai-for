import { Button } from "@/components/ui/button";
import { ShieldCheck, UserCheck, RotateCcw, Send } from "lucide-react";

interface PayrollPageHeaderProps {
  runId?: string;
  previewData?: any;
  statusTone?: any;
  canRunPayroll: boolean;
  onNavigateToValidation: () => void;
  onNavigateToApproval: () => void;
  onRecalculate: () => void;
  canSubmitForApproval?: boolean;
  isSubmittingForApproval?: boolean;
  onSubmitForApproval?: () => void;
}

export function PayrollPageHeader({
  canRunPayroll,
  onNavigateToValidation,
  onNavigateToApproval,
  onRecalculate,
  canSubmitForApproval = false,
  isSubmittingForApproval = false,
  onSubmitForApproval,
}: PayrollPageHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={onNavigateToValidation}
          className="h-9 gap-1.5 text-[13px] shadow-xs"
          title="View validation findings and rule violations"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-primary" />
          <span>Validation & Issues</span>
        </Button>

        {canRunPayroll ? (
          <Button
            variant="outline"
            size="sm"
            onClick={onRecalculate}
            className="h-9 gap-1.5 text-[13px] shadow-xs"
            title="Recalculate payroll figures on backend"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Recalculate Payroll</span>
          </Button>
        ) : null}

        {canSubmitForApproval && onSubmitForApproval ? (
          <Button size="sm" onClick={onSubmitForApproval} disabled={isSubmittingForApproval} className="h-9 gap-1.5 text-[13px] shadow-xs">
            <Send className="h-3.5 w-3.5" />
            <span>{isSubmittingForApproval ? "Submitting..." : "Submit for Approval"}</span>
          </Button>
        ) : null}

        <Button
          size="sm"
          onClick={onNavigateToApproval}
          className="h-9 gap-1.5 text-[13px] shadow-xs"
          title="Proceed to Review & Approval"
        >
          <UserCheck className="h-3.5 w-3.5" />
          <span>Review & Approval</span>
        </Button>
    </div>
  );
}
