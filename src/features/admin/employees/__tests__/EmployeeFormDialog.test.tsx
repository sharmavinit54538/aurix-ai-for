import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/setup";
import { departmentsApi } from "@/services/departmentsApi";
import { EmployeeFormDialog } from "../components/EmployeeFormDialog";
import { createEmptyEmployee } from "../utils/employeeStatus";

beforeAll(() => {
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
});

function installEmptyDesigsAndShifts() {
  server.use(
    http.get("*/api/v1/settings/designations", () =>
      HttpResponse.json({ success: true, data: { items: [] } }),
    ),
    http.get("*/api/v1/attendance/shifts", () =>
      HttpResponse.json({ success: true, data: { items: [] } }),
    ),
  );
}

describe("Add Employee Department * options", () => {
  it("accepts a typed designation without a dropdown", () => {
    const onDraftChange = vi.fn();
    render(
      <EmployeeFormDialog
        open={true}
        onOpenChange={vi.fn()}
        draft={createEmptyEmployee()}
        onDraftChange={onDraftChange}
        submitting={false}
        onSave={vi.fn()}
      />,
    );

    const designationInput = screen.getByRole("textbox", { name: "Designation *" });
    expect(screen.queryByText("Employee Code")).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Auto-generated if left blank")).not.toBeInTheDocument();
    expect(designationInput).toHaveAttribute("placeholder", "Enter designation");
    fireEvent.change(designationInput, { target: { value: "Cloud Architect" } });
    expect(onDraftChange).toHaveBeenCalledWith(
      expect.objectContaining({ designation: "Cloud Architect" }),
    );
  });

  it("normalizes department_name and departments array in departmentsApi.getDepartments", async () => {
    let seenLimit: string | null = null;
    server.use(
      http.get("*/api/v1/departments", ({ request }) => {
        seenLimit = new URL(request.url).searchParams.get("limit");
        return HttpResponse.json({
          success: true,
          data: {
            departments: [
              { id: "d1", department_name: "Platform Engineering", department_code: "ENG" },
              { id: "d2", title: "People Operations" },
            ],
          },
        });
      }),
    );

    const res = await departmentsApi.getDepartments({ limit: 200 });
    expect(seenLimit).toBe("100");
    expect(res.items.map((d) => ({ id: d.id, name: d.name }))).toEqual([
      { id: "d1", name: "Platform Engineering" },
      { id: "d2", name: "People Operations" },
    ]);
  });

  it("renders backend department_name options in the Department * dropdown", async () => {
    installEmptyDesigsAndShifts();
    server.use(
      http.get("*/api/v1/departments", () =>
        HttpResponse.json({
          success: true,
          data: {
            items: [
              { id: "d1", department_name: "Platform Engineering" },
              { id: "d2", department_name: "Revenue Operations" },
            ],
          },
        }),
      ),
    );

    const onDraftChange = vi.fn();
    render(
      <EmployeeFormDialog
        open={true}
        onOpenChange={vi.fn()}
        draft={createEmptyEmployee()}
        onDraftChange={onDraftChange}
        submitting={false}
        onSave={vi.fn()}
      />,
    );

    const deptTrigger = await waitFor(() => {
      const el = document.getElementById("emp-department") as HTMLButtonElement | null;
      expect(el).not.toBeNull();
      expect(el).not.toBeDisabled();
      return el!;
    });

    fireEvent.click(deptTrigger);

    expect(await screen.findByRole("option", { name: "Platform Engineering" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Revenue Operations" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("option", { name: "Platform Engineering" }));
    expect(onDraftChange).toHaveBeenCalledWith(
      expect.objectContaining({ department: "Platform Engineering" }),
    );
  });

  it("falls back to existing employee departments and defaults when /departments returns 404", async () => {
    installEmptyDesigsAndShifts();
    server.use(
      http.get("*/api/v1/departments", () =>
        HttpResponse.json({ detail: "Not Found" }, { status: 404 }),
      ),
    );

    const existingEmp = {
      ...createEmptyEmployee(),
      id: "emp-1",
      fullName: "Asha Rao",
      department: "Customer Success",
    };

    render(
      <EmployeeFormDialog
        open={true}
        onOpenChange={vi.fn()}
        draft={createEmptyEmployee()}
        onDraftChange={vi.fn()}
        submitting={false}
        onSave={vi.fn()}
        existingEmployees={[existingEmp]}
      />,
    );

    const deptTrigger = await waitFor(() => {
      const el = document.getElementById("emp-department") as HTMLButtonElement | null;
      expect(el).not.toBeNull();
      expect(el).not.toBeDisabled();
      return el!;
    });

    fireEvent.click(deptTrigger);
    expect(await screen.findByRole("option", { name: "Customer Success" })).toBeInTheDocument();
  });

  it("falls back to default departments when both API and existingEmployees are empty, and supports custom entry", async () => {
    installEmptyDesigsAndShifts();
    server.use(
      http.get("*/api/v1/departments", () =>
        HttpResponse.json({ success: true, data: { items: [] } }),
      ),
    );

    const onDraftChange = vi.fn();
    render(
      <EmployeeFormDialog
        open={true}
        onOpenChange={vi.fn()}
        draft={createEmptyEmployee()}
        onDraftChange={onDraftChange}
        submitting={false}
        onSave={vi.fn()}
      />,
    );

    const deptTrigger = await waitFor(() => {
      const el = document.getElementById("emp-department") as HTMLButtonElement | null;
      expect(el).not.toBeNull();
      expect(el).not.toBeDisabled();
      return el!;
    });

    fireEvent.click(deptTrigger);
    expect(await screen.findByRole("option", { name: "Engineering" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("option", { name: "Other (Enter custom)..." }));
    const customInput = await screen.findByPlaceholderText("Enter department name");
    fireEvent.change(customInput, { target: { value: "Legal & Compliance" } });
    expect(onDraftChange).toHaveBeenCalledWith(
      expect.objectContaining({ department: "Legal & Compliance" }),
    );
  });
});
