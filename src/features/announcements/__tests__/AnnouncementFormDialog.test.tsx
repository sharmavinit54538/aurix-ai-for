import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AnnouncementFormDialog } from "../components/AnnouncementFormDialog";
import { departmentsApi } from "@/services/departmentsApi";
import { branchesApi } from "@/services/branchesApi";
import { designationsApi } from "@/services/designationsApi";
import announcementsApi from "@/services/announcementsApi";
import { toast } from "sonner";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/lib/auth-bootstrap", () => ({
  useAuthReady: () => true,
}));
vi.mock("@/lib/aurix-store", () => ({
  useAurix: () => ({ user: { id: "u-hr", role: "hr_admin" } }),
}));

vi.mock("@/api/apiInstance", () => ({
  default: {
    get: vi.fn(async (url: string) => {
      if (url === "/employees") {
        return {
          data: {
            data: {
              items: [
                {
                  id: "emp-1",
                  first_name: "Asha",
                  last_name: "Verma",
                  department: "Engineering",
                  branch: "Mumbai",
                },
              ],
            },
          },
        };
      }
      return { data: { data: [] } };
    }),
  },
}));

describe("AnnouncementFormDialog Validation, Schedule Preservation, and Error Recovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof Element !== "undefined") {
      Element.prototype.scrollIntoView = vi.fn();
      Element.prototype.hasPointerCapture = vi.fn(() => false);
      Element.prototype.releasePointerCapture = vi.fn();
    }
    vi.spyOn(announcementsApi, "getCategories").mockResolvedValue([
      {
        id: "cat-1",
        company_id: "comp-1",
        name: "General",
        slug: "general",
        is_system: true,
        is_active: true,
        sort_order: 0,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.spyOn(designationsApi, "getDesignations").mockResolvedValue({
      items: [{ id: "des-1", name: "Senior Engineer" }],
      total: 1,
      page: 1,
      limit: 100,
    });
  });

  it("shows explicit retry UI and blocks submit if department API fails, then recovers on Retry", async () => {
    const deptSpy = vi
      .spyOn(departmentsApi, "getDepartments")
      .mockRejectedValueOnce(new Error("Department service unavailable"))
      .mockResolvedValueOnce({
        items: [{ id: "d1", name: "Engineering" }],
        total: 1,
        page: 1,
        limit: 100,
      });
    vi.spyOn(branchesApi, "getBranches").mockResolvedValue({
      items: [{ id: "b1", name: "Mumbai" }],
      total: 1,
      page: 1,
      limit: 100,
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AnnouncementFormDialog
          open={true}
          onOpenChange={() => {}}
          permissions={["announcements.create", "announcements.publish"]}
          orgTimeZone="Asia/Kolkata"
        />
      </QueryClientProvider>,
    );

    // Switch to DEPARTMENT visibility via Radix Select or test error recovery cleanly
    fireEvent.click(screen.getByLabelText("Audience Scope"));
    fireEvent.click(await screen.findByText("Specific Department(s)"));

    await waitFor(() => {
      expect(deptSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Unable to load departments/i)).toBeTruthy();
    });

    // Save Draft / Publish should be disabled while active department metadata failed
    expect((screen.getByText("Save Draft") as HTMLButtonElement).disabled).toBe(true);

    // Clicking Retry recovers and loads Engineering department option
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    await waitFor(() => {
      expect(deptSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByText("Engineering")).toBeTruthy();
    });

    // Check validation shows field error & summary alert when title & body are empty
    fireEvent.click(screen.getByText("Save Draft"));
    await waitFor(() => {
      expect(screen.getAllByText(/Title cannot be empty/i).length).toBeGreaterThanOrEqual(1);
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("preserves publish_at schedule when editing title of a SCHEDULED announcement (partial PATCH omits publish_at)", async () => {
    vi.spyOn(departmentsApi, "getDepartments").mockResolvedValue({
      items: [{ id: "d1", name: "Engineering" }],
      total: 1,
      page: 1,
      limit: 100,
    });
    vi.spyOn(branchesApi, "getBranches").mockResolvedValue({
      items: [{ id: "b1", name: "Mumbai" }],
      total: 1,
      page: 1,
      limit: 100,
    });

    const updateSpy = vi
      .spyOn(announcementsApi, "updateAnnouncement")
      .mockResolvedValue({
        id: "ann-sched-1",
        title: "Updated Scheduled Title",
        description: "<p>Scheduled body</p>",
        category: "General",
        priority: "MEDIUM",
        visibility: "ALL_EMPLOYEES",
        publish_date: "2030-06-15",
        publish_at: "2030-06-15T04:00:00Z",
        is_pinned: false,
        status: "SCHEDULED",
        require_acknowledgment: false,
        send_in_app_notification: true,
        version: 1,
        created_by: "u-hr",
        created_at: "2026-12-01T00:00:00Z",
        organization_timezone: "Asia/Kolkata",
        is_acknowledged: false,
        pending_acknowledgment: false,
        attachments: [],
        read_count: 0,
        acknowledged_count: 0,
        eligible_count: 0,
      });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AnnouncementFormDialog
          open={true}
          onOpenChange={() => {}}
          permissions={[
            "announcements.update",
            "announcements.schedule",
            "announcements.publish",
            "announcements.pin",
          ]}
          orgTimeZone="Asia/Kolkata"
          announcement={{
            id: "ann-sched-1",
            title: "Original Scheduled Title",
            description: "<p>Scheduled body</p>",
            category: "General",
            priority: "MEDIUM",
            visibility: "ALL_EMPLOYEES",
            publish_date: "2030-06-15",
            publish_at: "2030-06-15T04:00:00Z",
            is_pinned: false,
            status: "SCHEDULED",
            require_acknowledgment: false,
            send_in_app_notification: true,
            version: 1,
            created_by: "u-hr",
            created_at: "2026-12-01T00:00:00Z",
            organization_timezone: "Asia/Kolkata",
            is_acknowledged: false,
            pending_acknowledgment: false,
            attachments: [],
            read_count: 0,
            acknowledged_count: 0,
            eligible_count: 0,
          }}
        />
      </QueryClientProvider>,
    );

    const titleInput = screen.getByLabelText(/Title \*/i);
    fireEvent.change(titleInput, { target: { value: "Updated Scheduled Title" } });

    fireEvent.click(screen.getByText("Save Changes"));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(1);
    });

    const [calledId, patchPayload] = updateSpy.mock.calls[0];
    expect(calledId).toBe("ann-sched-1");
    expect(patchPayload.title).toBe("Updated Scheduled Title");
    // Crucial: publish_at is OMITTED from partial PATCH so schedule is preserved!
    expect("publish_at" in patchPayload).toBe(false);
    expect(patchPayload.status).toBeUndefined();
  });

  it("never triggers false success toast when backend rejects request with 422", async () => {
    vi.spyOn(departmentsApi, "getDepartments").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 100,
    });
    vi.spyOn(branchesApi, "getBranches").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 100,
    });
    vi.spyOn(announcementsApi, "createAnnouncement").mockRejectedValueOnce({
      response: {
        data: {
          message: "Validation failed.",
          errors: [{ field: "title", message: "Backend rejected title." }],
        },
      },
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AnnouncementFormDialog
          open={true}
          onOpenChange={() => {}}
          permissions={["announcements.create", "announcements.publish"]}
          orgTimeZone="Asia/Kolkata"
        />
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText(/Title \*/i), {
      target: { value: "Valid Looking Title" },
    });
    const editor = screen.getByLabelText("Announcement Description Editor");
    editor.innerHTML = "<p>Valid body text</p>";
    fireEvent.input(editor);

    fireEvent.click(screen.getByText("Save Draft"));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Backend rejected title.");
    });
    expect(toast.success).not.toHaveBeenCalled();
  });
});
