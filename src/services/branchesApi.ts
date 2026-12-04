import apiInstance from "@/api/apiInstance";

export interface Branch {
  id: string;
  name: string;
  branch_name?: string;
  code?: string | null;
  timezone?: string;
  state_code?: string | null;
  address?: string | null;
  is_active?: boolean;
}

export interface BranchesListResult {
  items: Branch[];
  total: number;
  page?: number;
  limit?: number;
}

function unwrapData<T>(res: any): T {
  const payload = res.data?.data ?? res.data;
  if (payload && typeof payload === "object" && "success" in payload) {
    if (payload.success === false) {
      throw new Error(payload.message || "API request failed");
    }
    return payload.data as T;
  }
  return payload as T;
}

export const branchesApi = {
  getBranches: async (
    params?: Record<string, unknown>,
    config?: { signal?: AbortSignal },
  ): Promise<BranchesListResult> => {
    const res = await apiInstance.get("/branches", {
      params,
      signal: config?.signal,
    });
    const payload = unwrapData<{ items?: Branch[]; total?: number; page?: number; limit?: number } | Branch[]>(
      res,
    );
    const items: Branch[] = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.items)
        ? payload.items
        : [];
    const normalized = items
      .filter((b) => b && (b.id != null || b.name))
      .map((b) => ({
        ...b,
        id: String(b.id ?? b.name),
        name: String(b.name ?? b.branch_name ?? b.id),
      }));
    return {
      items: normalized,
      total: Number(!Array.isArray(payload) ? (payload?.total ?? normalized.length) : normalized.length),
      page: !Array.isArray(payload) ? payload?.page : undefined,
      limit: !Array.isArray(payload) ? payload?.limit : undefined,
    };
  },

  getBranch: async (id: string, config?: { signal?: AbortSignal }): Promise<Branch> => {
    const res = await apiInstance.get(`/branches/${id}`, { signal: config?.signal });
    return unwrapData<Branch>(res);
  },
};

export default branchesApi;
