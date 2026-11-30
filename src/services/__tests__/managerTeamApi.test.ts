import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({ api: { get } }));

import { managerApi } from "../managerApi";

describe("manager team API", () => {
  beforeEach(() => get.mockReset());

  it("uses the registered managers team endpoint and returns its members", async () => {
    const member = { id: "employee-1", name: "Team Member" };
    get.mockResolvedValue({ data: { items: [member], meta: { total: 1, page: 1, limit: 20, pages: 1 } } });

    const result = await managerApi.getTeamMembers({ page: 1, limit: 20 });

    expect(get).toHaveBeenCalledWith("/managers/team?page=1&limit=20", {
      headers: { "x-skip-cache": "true" },
    });
    expect(result.items).toEqual([member]);
    expect(result.meta.total).toBe(1);
  });
});
