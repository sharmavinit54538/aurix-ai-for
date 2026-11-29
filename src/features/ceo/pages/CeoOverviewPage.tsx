import React from "react";
import { EmptyState } from "@/components/common/EmptyState";

export function CeoOverviewPage() {
  return (
    <div className="space-y-6 pb-12 text-left">
      {/* Main Content Area */}
      <EmptyState
        title="Data not available yet"
        description="CEO executive metrics, financial telemetry, and strategic decision feeds are currently not connected to a backend service."
      />
    </div>
  );
}

export default CeoOverviewPage;
