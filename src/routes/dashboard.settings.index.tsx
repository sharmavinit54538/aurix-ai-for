import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SettingsLayout } from "@/features/settings/components/SettingsLayout";
import type { SettingsSectionKey } from "@/features/settings/types";

export const Route = createFileRoute("/dashboard/settings/")({
  head: () => ({ meta: [{ title: "Settings — OFC360" }] }),
  component: SettingsIndexRouteComponent,
});

function SettingsIndexRouteComponent() {
  const search = Route.useSearch() as { section?: SettingsSectionKey };
  const navigate = useNavigate();

  return (
    <SettingsLayout
      initialSection={search?.section ?? null}
      onSectionChange={(section) => {
        void navigate({
          to: "/dashboard/settings",
          search: (section ? { section } : {}) as any,
        });
      }}
    />
  );
}
