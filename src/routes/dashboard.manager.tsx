import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/manager")({
  head: () => ({ meta: [{ title: "Manager Portal — OFC360" }] }),
  component: Outlet,
});
