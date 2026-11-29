import React, { useState, useEffect } from "react";
import {
  Search,
} from "lucide-react";
import { api } from "@/api";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { CtoKpiGrid, type CtoKpiItem } from "../components/CtoKpiGrid";
import { CtoSystemHealth, type SystemHealthItem } from "../components/CtoSystemHealth";
import { CtoCharts } from "../components/CtoCharts";
import { CtoAiInsights, type AiInsightItem } from "../components/CtoAiInsights";

export function CtoPortalPage() {
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [dateRange, setDateRange] = useState<"day" | "week" | "month" | "quarter">("month");

  const [kpis, setKpis] = useState<CtoKpiItem[]>([]);
  const [systemHealth, setSystemHealth] = useState<SystemHealthItem[]>([]);
  const [velocityTrend, setVelocityTrend] = useState<any[]>([]);
  const [deploymentTrend, setDeploymentTrend] = useState<any[]>([]);
  const [aiInsights, setAiInsights] = useState<AiInsightItem[]>([]);

  const fetchCtoMetrics = async () => {
    setLoading(true);
    try {
      const json: any = await api.get("/api/v1/cto/dashboard");
      if (json && json.success && json.data) {
        setKpis(json.data.kpis || []);
        setSystemHealth(json.data.systemHealth || []);
        setVelocityTrend(json.data.velocityTrend || []);
        setDeploymentTrend(json.data.deploymentTrend || []);
        setAiInsights(json.data.aiInsights || []);
      }
    } catch (err) {
      toast.error("Failed to sync CTO Portal metrics");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCtoMetrics();
  }, []);

  const filteredKpis = kpis.filter((k) =>
    k.title.toLowerCase().includes(search.toLowerCase()) ||
    k.value.toLowerCase().includes(search.toLowerCase()) ||
    k.change.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Date Range Selector & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter metrics, servers, models..."
            className="pl-9 text-xs h-9 bg-card/40 border-border/80"
          />
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-card/40 p-1 text-xs">
          {(["day", "week", "month", "quarter"] as const).map((range) => (
            <button
              key={range}
              onClick={() => setDateRange(range)}
              className={`rounded-md px-3 py-1 font-medium capitalize transition-colors cursor-pointer ${
                dateRange === range
                  ? "bg-purple-600 text-white font-semibold shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {range}
            </button>
          ))}
        </div>
      </div>

      {/* 20 CTO Summary KPI Cards Grid */}
      <CtoKpiGrid kpis={filteredKpis} loading={loading} />

      {/* Live System & Service Operational Health */}
      <CtoSystemHealth services={systemHealth} />

      {/* AI CTO Copilot Recommendations */}
      <CtoAiInsights insights={aiInsights} />

      {/* Engineering Velocity & CI/CD Deployment History Charts */}
      <CtoCharts velocityTrend={velocityTrend} deploymentTrend={deploymentTrend} />
    </div>
  );
}

export default CtoPortalPage;
