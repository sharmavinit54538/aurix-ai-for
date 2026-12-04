import { Link } from "@tanstack/react-router";
import { ChevronLeft, RefreshCw } from "lucide-react";
import { useState } from "react";
import { LatestAnnouncementsWidget } from "@/features/announcements/components/LatestAnnouncementsWidget";
import { Loader } from "@/components/aurix/Loader";
import { Button } from "@/components/ui/button";
import {
  RecruitmentDashboardCharts,
  RecruitmentHiringTrendChart,
} from "../components/RecruitmentDashboardCharts";
import { RecruitmentDashboardKpis } from "../components/RecruitmentDashboardKpis";
import { RecruitmentRecentActivity } from "../components/RecruitmentRecentActivity";
import { RECRUITMENT_MODULES_LIST } from "../constants/modules";
import { isPausedOnboardingDestination } from "@/lib/onboarding-feature";
import { useRecruitmentDashboard } from "../hooks/useRecruitmentDashboard";

type ViewMode = "modules" | "analytics";

export function RecruitmentDashboardPage() {
  const [viewMode, setViewMode] = useState<ViewMode>("modules");
  const { stats, funnel, byDept, monthlyHires, recent, isLoading, isError, refetch } =
    useRecruitmentDashboard();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <RecruitmentHubHeader viewMode={viewMode} onViewModeChange={setViewMode} />
        <Loader variant="panel" label="Loading recruitment dashboard..." skeletonRows={6} />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-6">
        <RecruitmentHubHeader viewMode={viewMode} onViewModeChange={setViewMode} />
        <div className="rounded-2xl border border-border bg-card/60 p-8 text-center">
          <p className="text-sm text-muted-foreground">
            Could not load dashboard data from the API. Please try again.
          </p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <RecruitmentHubHeader
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />

      {viewMode === "modules" ? (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {RECRUITMENT_MODULES_LIST.filter((module) => !isPausedOnboardingDestination(module.to)).map((module) => {
              const Icon = module.icon;
              return (
                <Link
                  key={module.id}
                  to={module.to as "/dashboard/recruitment/jobs"}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border/80 bg-card/45 backdrop-blur-md p-5 transition-all duration-300 hover:-translate-y-1 hover:border-indigo-500/40 hover:bg-card/75 hover:shadow-lg hover:shadow-indigo-500/5 text-left cursor-pointer"
                >
                  <div className="flex items-start gap-4">
                    <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br ${module.color}`}>
                      <Icon className="h-5 w-5 text-white" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="font-display text-sm font-semibold tracking-tight text-foreground transition-colors group-hover:text-indigo-400">
                        {module.title}
                      </h3>
                      <p className="text-xs text-muted-foreground leading-normal">
                        {module.description}
                      </p>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-6 animate-in fade-in duration-300 text-left">
          <RecruitmentDashboardKpis stats={stats} />
          <RecruitmentDashboardCharts funnel={funnel} byDept={byDept} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <RecruitmentHiringTrendChart monthlyHires={monthlyHires} className="lg:col-span-2" />
            <RecruitmentRecentActivity items={recent} />
          </div>
        </div>
      )}

      <LatestAnnouncementsWidget />
    </div>
  );
}

function RecruitmentHubHeader({
  viewMode,
  onViewModeChange,
}: {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      <div className="flex items-center bg-card/65 border border-border/80 p-0.5 rounded-lg">
        <Button
          variant={viewMode === "modules" ? "secondary" : "ghost"}
          size="sm"
          onClick={() => onViewModeChange("modules")}
          className="text-xs h-7 px-3 font-semibold rounded-md cursor-pointer"
        >
          Modules
        </Button>
        <Button
          variant={viewMode === "analytics" ? "secondary" : "ghost"}
          size="sm"
          onClick={() => onViewModeChange("analytics")}
          className="text-xs h-7 px-3 font-semibold rounded-md cursor-pointer"
        >
          Hiring Metrics
        </Button>
      </div>
    </div>
  );
}
