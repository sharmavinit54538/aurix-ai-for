import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api";
import { helpdeskApi } from "@/features/helpdesk/helpdeskApi";

type AssetAnalytics = {
  total_assets?: number;
  assigned_assets?: number;
  available_assets?: number;
  under_repair_assets?: number;
  lost_assets?: number;
  expiring_warranty_assets?: number;
};

function unwrap<T>(response: unknown): T {
  const outer = response as { data?: T | { data?: T } };
  const data = outer?.data;
  return (data && typeof data === "object" && "data" in data ? data.data : data) as T;
}

export default function ItOperationsPage() {
  const assets = useQuery({
    queryKey: ["it-operations", "assets-analytics"],
    queryFn: async () => unwrap<AssetAnalytics>(await api.get("assets/analytics")),
  });
  const helpdesk = useQuery({
    queryKey: ["it-operations", "helpdesk-metrics"],
    queryFn: () => helpdeskApi.getHelpdeskMetrics(),
  });

  const cards = [
    { label: "Total assets", value: assets.data?.total_assets, loading: assets.isLoading, error: assets.isError, to: "/dashboard/assets" },
    { label: "Assigned assets", value: assets.data?.assigned_assets, loading: assets.isLoading, error: assets.isError, to: "/dashboard/assets" },
    { label: "Available assets", value: assets.data?.available_assets, loading: assets.isLoading, error: assets.isError, to: "/dashboard/assets" },
    { label: "Under maintenance", value: assets.data?.under_repair_assets, loading: assets.isLoading, error: assets.isError, to: "/dashboard/assets" },
    { label: "Lost assets", value: assets.data?.lost_assets, loading: assets.isLoading, error: assets.isError, to: "/dashboard/assets" },
    { label: "Expiring warranties", value: assets.data?.expiring_warranty_assets, loading: assets.isLoading, error: assets.isError, to: "/dashboard/assets" },
    { label: "Open tickets", value: helpdesk.data?.open_tickets, loading: helpdesk.isLoading, error: helpdesk.isError, to: "/dashboard/helpdesk" },
    { label: "In progress tickets", value: helpdesk.data?.in_progress_tickets, loading: helpdesk.isLoading, error: helpdesk.isError, to: "/dashboard/helpdesk" },
    { label: "Urgent tickets", value: helpdesk.data?.urgent_tickets, loading: helpdesk.isLoading, error: helpdesk.isError, to: "/dashboard/helpdesk" },
  ];

  return (
    <main className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">IT operations</h1>
        <p className="text-sm text-muted-foreground">Organization assets and support activity</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(({ label, value, loading, error, to }) => (
          <Link key={label} to={to} className="rounded-xl border bg-card p-5 hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2" aria-label={`View ${label.toLowerCase()}`}>
            <div className="text-sm text-muted-foreground">{label}</div>
            <div className="mt-2 text-3xl font-semibold" aria-live="polite">
              {loading ? "Loading…" : error ? "Unavailable" : typeof value === "number" ? value.toLocaleString() : "Unavailable"}
            </div>
          </Link>
        ))}
      </div>
      {(assets.isError || helpdesk.isError) && (
        <div role="alert" className="rounded-xl border border-destructive p-4 text-sm">
          Some IT metrics could not be loaded. Check your access or try again.
          <button type="button" className="ml-3 underline" onClick={() => { void assets.refetch(); void helpdesk.refetch(); }}>Retry</button>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <Link to="/dashboard/assets" className="rounded-lg border px-4 py-2 hover:bg-accent">Manage assets</Link>
        <Link to="/dashboard/helpdesk" className="rounded-lg border px-4 py-2 hover:bg-accent">Open helpdesk</Link>
      </div>
    </main>
  );
}
