import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  workspace: {
    user: { id: "user-uuid", role: "employee", email: "alex@example.com", fullName: "Alex Rao" },
    employees: [],
  },
}));

vi.mock("@/api/apiInstance", () => ({ default: { get: mocks.get } }));
vi.mock("@/lib/aurix-store", () => ({ aurix: { get: () => mocks.workspace } }));

import { resolveCurrentEmployee } from "../portalSelfServiceApi";

describe("employee attendance profile", () => {
  beforeEach(() => mocks.get.mockReset());

  it("uses the company employee code from the authenticated profile", async () => {
    mocks.get.mockResolvedValueOnce({ data: { data: {
      id: "employee-uuid",
      employee_id: "EMP-101",
      first_name: "Alex",
      last_name: "Rao",
      department: "Engineering",
      designation: "Software Engineer",
      work_location: "Global HQ",
    } } });

    const profile = await resolveCurrentEmployee();

    expect(mocks.get).toHaveBeenCalledWith("/employees/me");
    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(profile).toMatchObject({
      id: "employee-uuid",
      employee_id: "EMP-101",
      department: "Engineering",
      designation: "Software Engineer",
      work_location: "Global HQ",
    });
  });

  it("leaves Employee ID empty when no code is assigned", async () => {
    mocks.get.mockResolvedValueOnce({ data: { data: {
      id: "employee-uuid",
      employee_id: "",
      department: "Engineering",
    } } });

    expect((await resolveCurrentEmployee())?.employee_id).toBe("");
  });
});
