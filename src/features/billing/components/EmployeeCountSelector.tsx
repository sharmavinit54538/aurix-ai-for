import React from "react";
import { Minus, Plus, Users, AlertCircle, Info } from "lucide-react";
import { DEFAULT_INCLUDED_EMPLOYEES } from "../utils/pricingCalculator";
import type { EmployeeCountValidationResult } from "../types/billingTypes";

export interface EmployeeCountSelectorProps {
  rawEmployeeInput: string;
  validation: EmployeeCountValidationResult;
  onInputChange: (nextRaw: string) => void;
  onStepChange: (delta: number) => void;
  disabled?: boolean;
}

export const EmployeeCountSelector: React.FC<EmployeeCountSelectorProps> = ({
  rawEmployeeInput,
  validation,
  onInputChange,
  onStepChange,
  disabled = false,
}) => {
  const isAtOrBelowMinimum =
    validation.valid && validation.employeeCount <= DEFAULT_INCLUDED_EMPLOYEES;

  return (
    <div
      data-testid="employee-seat-selector"
      className="flex flex-col items-center gap-2.5"
    >
      <div className="inline-flex flex-wrap items-center justify-center gap-3 rounded-xl border border-border bg-card px-3.5 py-2 shadow-xs">
        <label
          htmlFor="employee-count-input"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
        >
          <Users className="h-3.5 w-3.5 text-foreground/70" aria-hidden="true" />
          <span>Employees</span>
        </label>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onStepChange(-1)}
            disabled={disabled || isAtOrBelowMinimum}
            aria-label="Decrease employee count"
            data-testid="employee-count-decrement"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <input
            id="employee-count-input"
            data-testid="employee-count-input"
            type="text"
            inputMode="numeric"
            value={rawEmployeeInput}
            disabled={disabled}
            onChange={(e) => onInputChange(e.target.value)}
            aria-label="Number of employees"
            aria-invalid={!validation.valid}
            aria-describedby={
              !validation.valid
                ? "employee-count-error"
                : validation.belowIncludedMinimum
                  ? "employee-count-min-note"
                  : "employee-count-hint"
            }
            className={`h-8 w-20 rounded-lg border bg-background px-2 text-center text-sm font-semibold tabular-nums text-foreground outline-none transition ${
              !validation.valid
                ? "border-destructive focus:border-destructive focus:ring-2 focus:ring-destructive/20"
                : "border-input focus:border-primary focus:ring-2 focus:ring-primary/20"
            } disabled:cursor-not-allowed disabled:opacity-50`}
          />

          <button
            type="button"
            onClick={() => onStepChange(1)}
            disabled={disabled}
            aria-label="Increase employee count"
            data-testid="employee-count-increment"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <span
          id="employee-count-hint"
          className="text-xs text-muted-foreground tabular-nums"
        >
          50 seats included
        </span>
      </div>

      {!validation.valid && validation.error && (
        <div
          id="employee-count-error"
          role="alert"
          data-testid="employee-count-error"
          className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{validation.error}</span>
        </div>
      )}

      {validation.valid && validation.belowIncludedMinimum && (
        <div
          id="employee-count-min-note"
          data-testid="employee-count-min-note"
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/60 px-3 py-1.5 text-xs text-muted-foreground"
        >
          <Info className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span>
            Minimum included seats is 50; base plan covers up to 50 employees with ₹0 extra seat charges.
          </span>
        </div>
      )}
    </div>
  );
};
