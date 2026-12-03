import apiInstance from "@/api/apiInstance";

export type DocumentCategory =
  | "Identity"
  | "Education"
  | "Employment"
  | "Tax & Compliance"
  | "Other"
  | string;

export interface EmployeeDocument {
  id: string;
  name: string;
  title?: string;
  category: DocumentCategory;
  file_type?: string;
  file_size?: string;
  status: "verified" | "pending" | "rejected" | string;
  uploaded_at: string;
  file_url?: string;
  rejection_reason?: string;
  categoryId?: string;
  type?: string;
  description?: string;
  expiryDate?: string;
  fileName?: string;
}

export type MyDocumentItem = EmployeeDocument;

export interface ProvisionSlip {
  id: string;
  asset_name: string;
  asset_tag: string;
  category: string;
  assigned_date: string;
  status: string;
  slipNumber?: string;
  periodName?: string;
  employeeName?: string;
  provisionedAmount?: number;
  generatedAt?: string;
}

export interface SalarySlipRecord {
  id: string;
  runId?: string;
  employeeId?: string;
  periodName?: string;
  payslipNumber?: string;
  grossEarnings?: number;
  totalDeductions?: number;
  netPay?: number;
  finalizedAt?: string;
  status?: string;
}

export interface DocumentCategoryItem {
  id: string;
  name: string;
}

function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export { triggerFileDownload };

export const myDocumentsApi = {
  getDocuments: async (): Promise<EmployeeDocument[]> => {
    const res = await apiInstance.get("/documents/my");
    const d = res.data?.data ?? res.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  },
  getSalarySlips: async (): Promise<any[]> => {
    const res = await apiInstance.get("/documents/my/salary-slips");
    const d = res.data?.data ?? res.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  },
  getProvisionSlips: async (): Promise<ProvisionSlip[]> => {
    const res = await apiInstance.get("/documents/my/provision-slips");
    const d = res.data?.data ?? res.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  },
  uploadDocument: async (payload: unknown) => {
    const res = await apiInstance.post("/documents/my", payload);
    return res.data?.data ?? res.data;
  },
  reuploadDocument: async (id: string, payload: unknown) => {
    const res = await apiInstance.put(`/documents/my/${id}`, payload);
    return res.data?.data ?? res.data;
  },
  deleteDocument: async (id: string) => {
    const res = await apiInstance.delete(`/documents/my/${id}`);
    return res.data?.data ?? res.data ?? { success: true };
  },

  // New methods expected by hooks
  listCategories: async (): Promise<DocumentCategoryItem[]> => {
    const res = await apiInstance.get("/documents/categories");
    const d = res.data?.data ?? res.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  },

  listMyDocuments: async (employeeId: string, searchQuery?: string): Promise<EmployeeDocument[]> => {
    const params: Record<string, string> = {};
    if (employeeId) params.employee_id = employeeId;
    if (searchQuery) params.search = searchQuery;
    const res = await apiInstance.get("/documents/my", { params });
    const d = res.data?.data ?? res.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  },

  listMySalarySlips: async (): Promise<SalarySlipRecord[]> => {
    const res = await apiInstance.get("/documents/my/salary-slips");
    const d = res.data?.data ?? res.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  },

  listMyProvisionSlips: async (employeeId?: string): Promise<ProvisionSlip[]> => {
    const params: Record<string, string> = {};
    if (employeeId) params.employee_id = employeeId;
    const res = await apiInstance.get("/documents/my/provision-slips", { params });
    const d = res.data?.data ?? res.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  },

  uploadMyDocument: async (payload: {
    employeeId: string;
    categoryId: string;
    name: string;
    type: string;
    description?: string;
    expiryDate?: string;
    file: File;
  }) => {
    const formData = new FormData();
    formData.append("employee_id", payload.employeeId);
    formData.append("category_id", payload.categoryId);
    formData.append("name", payload.name);
    formData.append("type", payload.type);
    if (payload.description) formData.append("description", payload.description);
    if (payload.expiryDate) formData.append("expiry_date", payload.expiryDate);
    formData.append("file", payload.file);
    const res = await apiInstance.post("/documents/my", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data?.data ?? res.data;
  },

  reuploadMyDocument: async (id: string, payload: {
    name: string;
    type: string;
    description?: string;
    expiryDate?: string;
    file: File;
  }) => {
    const formData = new FormData();
    formData.append("name", payload.name);
    formData.append("type", payload.type);
    if (payload.description) formData.append("description", payload.description);
    if (payload.expiryDate) formData.append("expiry_date", payload.expiryDate);
    formData.append("file", payload.file);
    const res = await apiInstance.put(`/documents/my/${id}`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data?.data ?? res.data;
  },

  deleteMyDocument: async (id: string) => {
    const res = await apiInstance.delete(`/documents/my/${id}`);
    return res.data?.data ?? res.data ?? { success: true };
  },

  downloadMyDocument: async (id: string): Promise<Blob> => {
    const res = await apiInstance.get(`/documents/my/${id}/download`, {
      responseType: "blob",
    });
    return res.data as Blob;
  },

  downloadMySalarySlip: async (runId: string, employeeId: string): Promise<Blob> => {
    const res = await apiInstance.get(`/api/v1/payroll/payslips/${runId}/pdf`, {
      responseType: "blob",
    });
    return res.data as Blob;
  },

  downloadMyProvisionSlip: async (slip: ProvisionSlip): Promise<Blob> => {
    const res = await apiInstance.get(`/documents/my/provision-slips/${slip.id}/download`, {
      responseType: "blob",
    });
    return res.data as Blob;
  },

  triggerFileDownload,
};

export default myDocumentsApi;
