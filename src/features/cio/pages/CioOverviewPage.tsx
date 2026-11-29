import React from "react";
import { EmptyState } from "@/components/common/EmptyState";

export function CioOverviewPage() {
  return (
    <div className="space-y-6 pb-12 text-left">
      <EmptyState
        title="Data not available yet"
        description="Enterprise IT operations, global infrastructure telemetry, and security audit feeds are currently not connected to a backend service."
      />
    </div>
  );
}

export default CioOverviewPage;
