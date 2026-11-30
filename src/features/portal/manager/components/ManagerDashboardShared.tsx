import React, { Component, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ChevronRight, DatabaseZap, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MissingApiNotice } from "@/store/managerDashboard/managerDashboardTypes";

export function DashboardCard({
  children,
  className = "",
  noPad = false,
}: {
  children: React.ReactNode;
  className?: string;
  noPad?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border border-border bg-card shadow-xs ${
        noPad ? "" : "p-5"
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function DashboardSectionHeader({
  title,
  subtitle,
  link,
  linkLabel = "View more",
  action,
}: {
  title: string;
  subtitle?: string;
  link?: string;
  linkLabel?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="font-display text-base font-semibold tracking-tight text-foreground sm:text-lg">
          {title}
        </h2>
        {subtitle ? (
          <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>
        ) : null}
      </div>
      {action ||
        (link ? (
          <Link
            to={link as any}
            className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground/80 transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {linkLabel}
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        ) : null)}
    </div>
  );
}

export function DomainErrorState({
  title,
  message,
  onRetry,
  isRetrying = false,
}: {
  title: string;
  message?: string | null;
  onRetry?: () => void;
  isRetrying?: boolean;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-5 text-center"
    >
      <AlertTriangle className="h-5 w-5 text-destructive" />
      <p className="text-sm font-medium text-foreground">{title}</p>
      {message ? (
        <p className="max-w-md text-xs text-muted-foreground">{message}</p>
      ) : null}
      {onRetry ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isRetrying}
          onClick={onRetry}
          className="mt-1 h-8 gap-1.5 text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRetrying ? "animate-spin" : ""}`} />
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export function DomainMissingApiState({
  notice,
  actionHref,
  actionLabel = "Open module",
}: {
  notice: MissingApiNotice;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-border bg-muted/20 p-4 text-left">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
          <DatabaseZap className="h-4 w-4" />
        </span>
        <div>
          <p className="text-sm font-medium text-foreground">
            {notice.domain} API Pending Backend Contract
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{notice.reason}</p>
          {notice.expectedEndpoints.length > 0 ? (
            <p className="mt-1.5 font-mono text-[11px] text-muted-foreground">
              Required: {notice.expectedEndpoints.join(" | ")}
            </p>
          ) : null}
        </div>
      </div>
      {actionHref ? (
        <Link
          to={actionHref as any}
          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-primary/40"
        >
          {actionLabel}
          <ChevronRight className="h-3 w-3" />
        </Link>
      ) : null}
    </div>
  );
}

interface WidgetErrorBoundaryProps {
  name: string;
  children: ReactNode;
}

interface WidgetErrorBoundaryState {
  hasError: boolean;
}

export class WidgetErrorBoundary extends Component<
  WidgetErrorBoundaryProps,
  WidgetErrorBoundaryState
> {
  constructor(props: WidgetErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): WidgetErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(`Error in manager widget "${this.props.name}":`, error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <DashboardCard>
          <DomainErrorState
            title={`Unable to render ${this.props.name}`}
            message="An unexpected UI error occurred inside this widget."
            onRetry={() => this.setState({ hasError: false })}
          />
        </DashboardCard>
      );
    }
    return this.props.children;
  }
}
