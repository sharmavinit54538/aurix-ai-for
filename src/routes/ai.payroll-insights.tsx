import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Banknote, RefreshCw } from "lucide-react";
import apiInstance from "@/api/apiInstance";
import { AIHero } from "@/components/aurix/AIModule";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type Metric = { label: string; value: string | number };

export const Route = createFileRoute("/ai/payroll-insights")({
  head: () => ({ meta: [{ title: "AI Payroll Insights — OFC360" }] }),
  component: PayrollInsightsPage,
});

function PayrollInsightsPage() {
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiInstance.get("/api/v1/ai/payroll/dashboard");
      const data = response.data?.data ?? response.data;
      const raw = Array.isArray(data?.kpis) ? data.kpis : Array.isArray(data?.kpi) ? data.kpi : [];
      const summary = data?.summary && typeof data.summary === "object"
        ? Object.entries(data.summary).flatMap(([key, value]) =>
            typeof value === "number" || typeof value === "string"
              ? [{ label: key.replace(/([A-Z])/g, " $1").replace(/_/g, " ").trim(), value }]
              : [])
        : [];
      setMetrics(raw.flatMap((item: unknown) => {
        if (!item || typeof item !== "object") return [];
        const metric = item as Record<string, unknown>;
        const label = metric.label ?? metric.title;
        const value = metric.value ?? metric.score;
        return typeof label === "string" && (typeof value === "string" || typeof value === "number")
          ? [{ label, value }]
          : [];
      }).concat(summary));
    } catch (err) {
      setMetrics([]);
      setError(err instanceof Error ? err.message : "Unable to load payroll insights");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return <div>
    <AIHero icon={Banknote} eyebrow="AI Payroll Insights" title="Payroll insights"
      description="Payroll metrics supplied by the authorized payroll service." lastAnalysis="Payroll service" />
    {loading ? <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
    </div> : error ? <div role="alert" className="m-6 rounded-xl border border-destructive/30 p-5 text-destructive">
      <p>{error}</p><Button variant="outline" onClick={() => void load()} className="mt-3 gap-2"><RefreshCw className="h-4 w-4" />Retry</Button>
    </div> : metrics.length ? <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
      {metrics.map((metric) => <div key={metric.label} className="rounded-2xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">{metric.label}</p>
        <p className="mt-2 text-2xl font-semibold tabular-nums">{metric.value}</p>
      </div>)}
    </div> : <p className="p-6 text-sm text-muted-foreground">No payroll insights are available yet.</p>}
  </div>;
}
