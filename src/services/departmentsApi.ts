import apiInstance from "@/api/apiInstance";

export interface Department {
  id: string;
  name: string;
  department_name?: string;
  code?: string;
  description?: string;
  head_name?: string;
  head_id?: string;
  employee_count?: number;
  status?: string;
}

export interface DepartmentsListResponse {
  items: Department[];
  total: number;
  page: number;
  limit: number;
}

const NESTED_RECORD_KEYS = [
  "department",
  "item",
  "department_details",
  "departmentDetails",
  "result",
  "record",
  "attributes",
  "payload",
  "data",
] as const;

function readNonEmptyString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return "";
}

function unwrapDepartmentRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};

  let obj = { ...(raw as Record<string, unknown>) };
  for (let depth = 0; depth < 3; depth += 1) {
    if (
      obj.department_name ||
      obj.dept_name ||
      obj.title ||
      obj.name ||
      obj.label ||
      obj.id != null
    ) {
      return obj;
    }
    const nestedKey = NESTED_RECORD_KEYS.find((key) => {
      const val = obj[key];
      return val && typeof val === "object" && !Array.isArray(val);
    });
    if (!nestedKey) break;
    obj = { ...obj, ...(obj[nestedKey] as Record<string, unknown>) };
  }
  return obj;
}

function normalizeDepartment(raw: unknown): Department | null {
  if (typeof raw === "string") {
    const name = raw.trim();
    return name ? { id: name, name, department_name: name } : null;
  }

  const record = unwrapDepartmentRecord(raw);
  const name = readNonEmptyString(
    record.department_name,
    record.dept_name,
    record.title,
    record.name,
    record.label,
  );
  if (!name) return null;

  const id =
    readNonEmptyString(record.id, record.department_id, record._id) || name;

  return {
    id,
    name,
    department_name: name,
    code: readNonEmptyString(record.code, record.department_code) || undefined,
    description: readNonEmptyString(record.description) || undefined,
    head_name:
      readNonEmptyString(record.head_name, record.manager_name) || undefined,
    head_id:
      readNonEmptyString(record.head_id, record.manager_id) || undefined,
    employee_count:
      record.employee_count != null && !Number.isNaN(Number(record.employee_count))
        ? Number(record.employee_count)
        : undefined,
    status: readNonEmptyString(record.status) || undefined,
  };
}

function extractDepartmentEntries(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];

  const obj = payload as Record<string, unknown>;
  for (const key of ["items", "departments", "records", "results", "data"]) {
    const candidate = obj[key];
    if (Array.isArray(candidate)) return candidate;
  }

  if (obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)) {
    return extractDepartmentEntries(obj.data);
  }

  return [];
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

export const departmentsApi = {
  getDepartments: async (
    params?: { limit?: number; search?: string },
    config?: { signal?: AbortSignal },
  ): Promise<DepartmentsListResponse> => {
    const normalizedParams = params ? { ...params } : undefined;
    if (normalizedParams?.limit != null && Number.isFinite(Number(normalizedParams.limit))) {
      normalizedParams.limit = Math.min(Math.max(Math.trunc(Number(normalizedParams.limit)), 1), 100);
    }

    const res = await apiInstance.get("/departments", {
      params: normalizedParams,
      signal: config?.signal,
    });
    const payload = unwrapData<Record<string, unknown> | unknown[]>(res);
    const rawItems = extractDepartmentEntries(payload);
    const items = rawItems
      .map(normalizeDepartment)
      .filter((dept): dept is Department => dept !== null);
    const meta = payload && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {};

    return {
      items,
      total: Number(meta.total ?? items.length),
      page: Number(meta.page ?? 1),
      limit: Number(meta.limit ?? items.length),
    };
  },

  getDepartment: async (id: string): Promise<Department> => {
    const res = await apiInstance.get(`/departments/${id}`);
    const payload = unwrapData<unknown>(res);
    return (
      normalizeDepartment(payload) ?? {
        id,
        name: "",
      }
    );
  },
};

export default departmentsApi;