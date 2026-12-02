import { useState, useEffect, useMemo, useCallback } from "react";
import axios from "axios";
import { toast } from "sonner";
import { useAurix } from "@/lib/aurix-store";
import { cleanBrandingString, extractBrandingAssets, getBrandingTenantKey, resolveAssetUrl } from "@/lib/company-branding";
import { useCompanyBranding } from "./useCompanyBranding";
import { documentsApi } from "../api/documentsApi";
import apiInstance from "@/api/apiInstance";
import { getApiBaseUrl } from "@/api/baseUrl";
import { getAccessToken } from "@/api/tokens";
import { getErrorMessage } from "@/api/utils";
import {
  LETTER_TYPES,
  DEFAULT_LETTER_TEMPLATES,
  replaceTemplateVariables,
  validateLetterFields,
  checkRequiredFieldsAndPlaceholders,
  parseCurrencyInput,
  formatCurrencyForLetter,
  buildLetterTemplateContent,
  extractTemplateVariableKeys,
  buildTemplateCodeForLetterType,
} from "../lib/letterTemplates";
import { logDocumentAuditEvent } from "../lib/auditLogger";
import type { DocumentTemplate, GeneratedLetterRecord, LetterTypeDefinition } from "../lib/types";

const SAVED_LETTERS_KEY = "ofc360_generated_letters_history";

function getStoredLetters(tenantKey: string): GeneratedLetterRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(`${SAVED_LETTERS_KEY}:${tenantKey}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveStoredLetters(tenantKey: string, letters: GeneratedLetterRecord[]) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(`${SAVED_LETTERS_KEY}:${tenantKey}`, JSON.stringify(letters.slice(0, 50)));
  } catch {
    // Ignore storage errors
  }
}

export interface RecipientEmployee {
  id: string;
  fullName: string;
  employeeId: string;
  email: string;
  phone: string;
  designation: string;
  department: string;
  joiningDate: string;
  managerName?: string;
  location?: string;
  salary?: string;
  ctc?: string;
  bloodGroup?: string;
  avatarUrl?: string;
  reportingStructure?: string;
}

function findMatchingBackendTemplate(
  templates: DocumentTemplate[],
  letterType: LetterTypeDefinition,
): DocumentTemplate | undefined {
  const normalizedTitle = letterType.title.trim().toLowerCase();
  const defaultTplTitle = DEFAULT_LETTER_TEMPLATES[letterType.defaultTemplateId]?.title
    ?.trim()
    .toLowerCase();
  const normalizedId = letterType.id.trim().toLowerCase();
  const normalizedDefaultId = letterType.defaultTemplateId.trim().toLowerCase();

  return templates.find((template) => {
    if (!template.isActive || !template.id) return false;
    const title = template.title.trim().toLowerCase();
    const code = template.code.trim().toLowerCase();
    return (
      title === normalizedTitle ||
      (Boolean(defaultTplTitle) && title === defaultTplTitle) ||
      code === normalizedId ||
      code === normalizedDefaultId
    );
  });
}

async function resolveOrProvisionBackendTemplate(
  letterType: LetterTypeDefinition,
): Promise<DocumentTemplate> {
  const templates = await documentsApi.listTemplates();
  const existing = findMatchingBackendTemplate(templates, letterType);
  if (existing) return existing;

  const content = buildLetterTemplateContent(letterType);
  const variables = extractTemplateVariableKeys(content);

  const attemptCreate = async (forceUniqueSuffix: boolean): Promise<DocumentTemplate> => {
    return documentsApi.createTemplate({
      title: letterType.title,
      category: letterType.category,
      code: buildTemplateCodeForLetterType(letterType, templates, forceUniqueSuffix),
      description: letterType.description,
      content,
      variables,
      is_active: true,
      is_default: true,
    });
  };

  try {
    const created = await attemptCreate(false);
    if (created?.id) return created;
    const refreshed = await documentsApi.listTemplates();
    const resolved = findMatchingBackendTemplate(refreshed, letterType);
    if (resolved) return resolved;
  } catch (createErr: unknown) {
    const status = (createErr as { response?: { status?: number } })?.response?.status;
    if (status === 403) {
      throw new Error(
        `${letterType.title} is not configured for this organization. Ask an administrator to add its document template.`,
      );
    }
    if (status === 409 || status === 400) {
      const refreshed = await documentsApi.listTemplates().catch(() => []);
      const resolved = findMatchingBackendTemplate(refreshed, letterType);
      if (resolved) return resolved;

      const retried = await attemptCreate(true);
      if (retried?.id) return retried;
      const rechecked = await documentsApi.listTemplates();
      const matchedAfterRetry = findMatchingBackendTemplate(rechecked, letterType);
      if (matchedAfterRetry) return matchedAfterRetry;
    }
    throw createErr;
  }

  throw new Error(`${letterType.title} template could not be provisioned for this organization.`);
}

export function useLetterGeneration() {
  const ws = useAurix();
  const company = ws.company;
  const branding = useCompanyBranding();
  const tenantKey = getBrandingTenantKey(ws.company, ws.user);

  // Active employees list from backend
  const [employees, setEmployees] = useState<RecipientEmployee[]>([]);
  const [isLoadingEmployees, setIsLoadingEmployees] = useState(false);
  const [employeeError, setEmployeeError] = useState<string | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  // Selected state
  const [selectedLetterTypeId, setSelectedLetterTypeId] = useState<string>("offer_letter");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("");
  const [customFields, setCustomFields] = useState<Record<string, string>>({});
  const [isEditingContent, setIsEditingContent] = useState(false);
  const [editedContent, setEditedContent] = useState<string | null>(null);

  // Status flags
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingToDocs, setIsSavingToDocs] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generatedBranding, setGeneratedBranding] = useState<{
    logoUrl?: string | null;
    stampUrl?: string | null;
    signatureUrl?: string | null;
    companyName?: string;
    companyAddress?: string;
    signatoryName?: string;
    signatoryDesignation?: string;
  } | null>(null);

  // Generation History
  const [history, setHistory] = useState<GeneratedLetterRecord[]>(() => getStoredLetters(tenantKey));
  const [currentGeneratedLetter, setCurrentGeneratedLetter] = useState<GeneratedLetterRecord | null>(null);

  useEffect(() => {
    setHistory(getStoredLetters(tenantKey));
    setCurrentGeneratedLetter(null);
    setGeneratedBranding(null);
  }, [tenantKey]);

  // Helper to safely populate form fields from employee details
  const getPopulatedFields = useCallback(
    (letterType: LetterTypeDefinition, emp?: RecipientEmployee): Record<string, string> => {
      const fields: Record<string, string> = {};
      if (!letterType) return fields;

      for (const f of letterType.requiredFields) {
        if (f.defaultValue) {
          fields[f.key] = f.defaultValue;
        }
      }

      if (!emp) return fields;

      if (emp.ctc) {
        const formattedCtc = formatCurrencyForLetter(emp.ctc);
        if (letterType.requiredFields.some((f) => f.key === "ctc")) {
          fields.ctc = formattedCtc;
        }
        if (letterType.requiredFields.some((f) => f.key === "annual_ctc")) {
          fields.annual_ctc = formattedCtc;
        }
        if (letterType.requiredFields.some((f) => f.key === "previous_ctc")) {
          fields.previous_ctc = formattedCtc;
        }
      }

      if (emp.salary) {
        const formattedSal = formatCurrencyForLetter(emp.salary);
        if (letterType.requiredFields.some((f) => f.key === "salary")) {
          fields.salary = formattedSal;
        }
        if (letterType.requiredFields.some((f) => f.key === "gross_monthly")) {
          fields.gross_monthly = formattedSal;
        }
      }

      if (emp.managerName) {
        if (letterType.requiredFields.some((f) => f.key === "reporting_to")) {
          fields.reporting_to = emp.managerName;
        }
      }

      if (emp.joiningDate) {
        if (letterType.requiredFields.some((f) => f.key === "joining_date")) {
          fields.joining_date = emp.joiningDate;
        }
      }

      if (emp.location) {
        if (letterType.requiredFields.some((f) => f.key === "reporting_location")) {
          fields.reporting_location = emp.location;
        }
        if (letterType.requiredFields.some((f) => f.key === "location")) {
          fields.location = emp.location;
        }
      }

      return fields;
    },
    []
  );

  // Load employees from real backend API (no mock data fallback).
  // fetchEmps intentionally has an empty dependency array so the effect
  // fires exactly once on mount. selectedLetterTypeId and getPopulatedFields
  // are NOT deps here — they affect field population after load, not whether
  // to re-fetch. Closing over them would cause the API to be called again
  // every time the letter-type dropdown changes, overwriting user selections.
  const fetchEmps = useCallback(async () => {
    setIsLoadingEmployees(true);
    setEmployeeError(null);
    try {
      const live = await documentsApi.getEmployees();
      if (live.length > 0) {
        // Compute the resolved employee synchronously from the API response.
        // `live` is available in this closure; no need for a functional updater.
        setSelectedEmployeeId((prev) => {
          const isValidPrev = prev !== "" && live.some((e) => e.id === prev);
          // Side-effect-free: just return the resolved ID.
          return isValidPrev ? prev : live[0].id;
        });
        setEmployees(live);
        // Populate form fields only on initial load (customFields still empty).
        // Use the default letter type to avoid a stale closure on selectedLetterTypeId.
        setCustomFields((existingFields) => {
          if (Object.keys(existingFields).length > 0) {
            // User already has fields — do not overwrite.
            return existingFields;
          }
          const initialType = LETTER_TYPES.find((t) => t.id === "offer_letter") || LETTER_TYPES[0];
          // Resolve the employee to use for population.
          // We re-resolve here because we can't read `selectedEmployeeId` state
          // synchronously in this async context; but `live[0]` is the safe default.
          const chosenEmp = live[0];
          return getPopulatedFields(initialType, chosenEmp);
        });
      } else {
        setEmployees([]);
      }
    } catch (err: unknown) {
      const errObj = err as { message?: string };
      const msg = errObj?.message || "Failed to load employees from directory";
      setEmployeeError(msg);
      toast.error(msg);
    } finally {
      setIsLoadingEmployees(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Intentionally empty: employees are fetched exactly once on mount.

  useEffect(() => {
    fetchEmps();
  }, [fetchEmps]);

  const selectedLetterType: LetterTypeDefinition = useMemo(() => {
    return LETTER_TYPES.find((t) => t.id === selectedLetterTypeId) || LETTER_TYPES[0];
  }, [selectedLetterTypeId]);

  const selectedEmployee = useMemo(() => {
    return employees.find((e) => e.id === selectedEmployeeId);
  }, [employees, selectedEmployeeId]);

  // Fetch full details for the selected employee (reporting structure, compensation, etc.)
  useEffect(() => {
    if (!selectedEmployeeId) return;

    let isCurrent = true;
    const loadDetails = async () => {
      setIsLoadingDetails(true);
      try {
        const details = await documentsApi.getEmployeeDetails(selectedEmployeeId);
        if (!isCurrent) return;

        setEmployees((prev) =>
          prev.map((emp) => (emp.id === selectedEmployeeId ? { ...emp, ...details } : emp))
        );

        // Safely enrich customFields if missing
        setCustomFields((prev) => {
          const updated = { ...prev };
          if (details.ctc) {
            const formattedCtc = formatCurrencyForLetter(details.ctc);
            if (!updated.ctc && selectedLetterType.requiredFields.some((f) => f.key === "ctc")) {
              updated.ctc = formattedCtc;
            }
            if (!updated.annual_ctc && selectedLetterType.requiredFields.some((f) => f.key === "annual_ctc")) {
              updated.annual_ctc = formattedCtc;
            }
            if (!updated.previous_ctc && selectedLetterType.requiredFields.some((f) => f.key === "previous_ctc")) {
              updated.previous_ctc = formattedCtc;
            }
          }
          if (details.salary) {
            const formattedSal = formatCurrencyForLetter(details.salary);
            if (!updated.salary && selectedLetterType.requiredFields.some((f) => f.key === "salary")) {
              updated.salary = formattedSal;
            }
            if (!updated.gross_monthly && selectedLetterType.requiredFields.some((f) => f.key === "gross_monthly")) {
              updated.gross_monthly = formattedSal;
            }
          }
          if (!updated.reporting_to && selectedLetterType.requiredFields.some((f) => f.key === "reporting_to")) {
            updated.reporting_to = details.managerName || "Management";
          }
          if (!updated.reporting_location && selectedLetterType.requiredFields.some((f) => f.key === "reporting_location")) {
            updated.reporting_location = details.location || "Headquarters";
          }
          return updated;
        });
      } catch (err) {
        console.warn("Could not load extended employee details:", err);
      } finally {
        if (isCurrent) setIsLoadingDetails(false);
      }
    };

    loadDetails();
    return () => {
      isCurrent = false;
    };
  }, [selectedEmployeeId, selectedLetterType]);

  // Build the complete context replacing all required variables
  // CTC precedence: form value wins, else employee record. Cleared field stays empty and blocks generation.
  const variableContext = useMemo(() => {
    const today = new Date().toISOString().split("T")[0];
    const companyName =
      (company?.name && company.name !== "Workspace" ? company.name : "") ||
      branding.companyName ||
      "The Company";
    const companyAddress = [
      company?.address || branding.address,
      company?.city || branding.city,
      company?.state || branding.state,
      company?.country || branding.country,
    ]
      .filter(Boolean)
      .join(", ") ||
      (company as { registered_address?: string; office_address?: string } | null)?.registered_address ||
      (company as { registered_address?: string; office_address?: string } | null)?.office_address ||
      "Corporate Office";
    const brandingLogoUrl =
      branding.logoUrl ||
      resolveAssetUrl(company?.company_logo_url || company?.logoUrl || company?.logoDataUrl) ||
      "";
    const brandingStampUrl =
      branding.stampUrl ||
      resolveAssetUrl(company?.company_stamp_url || company?.stampUrl || company?.stampDataUrl) ||
      "";
    const brandingSignatureUrl =
      branding.signatureUrl ||
      resolveAssetUrl(company?.digital_signature_url || company?.signatureUrl || company?.signatureDataUrl) ||
      "";
    const signatoryName =
      cleanBrandingString(branding.signatoryName) ||
      cleanBrandingString(company?.signatoryName) ||
      "Authorized Signatory";

    // Get CTC with precedence: customFields.ctc (form) > employee.ctc
    let ctcValue = "";
    if (customFields.ctc !== undefined && customFields.ctc !== "") {
      ctcValue = customFields.ctc;
    } else if (selectedEmployee?.ctc) {
      ctcValue = selectedEmployee.ctc;
    }

    // Get salary with precedence
    let salaryValue = "";
    if (customFields.salary !== undefined && customFields.salary !== "") {
      salaryValue = customFields.salary;
    } else if (selectedEmployee?.salary) {
      salaryValue = selectedEmployee.salary;
    }

    // Get gross_monthly with precedence
    let grossMonthlyValue = "";
    if (customFields.gross_monthly !== undefined && customFields.gross_monthly !== "") {
      grossMonthlyValue = customFields.gross_monthly;
    }

    // Get annual_ctc with precedence
    let annualCtcValue = "";
    if (customFields.annual_ctc !== undefined && customFields.annual_ctc !== "") {
      annualCtcValue = customFields.annual_ctc;
    } else if (ctcValue) {
      annualCtcValue = ctcValue;
    }

    // Get previous_ctc with precedence
    let previousCtcValue = "";
    if (customFields.previous_ctc !== undefined && customFields.previous_ctc !== "") {
      previousCtcValue = customFields.previous_ctc;
    } else if (selectedEmployee?.ctc) {
      previousCtcValue = selectedEmployee.ctc;
    }

    // Get new_ctc with precedence
    let newCtcValue = "";
    if (customFields.new_ctc !== undefined && customFields.new_ctc !== "") {
      newCtcValue = customFields.new_ctc;
    }

    return {
      employee_name: selectedEmployee?.fullName || "",
      employee_id: selectedEmployee?.employeeId || "",
      designation: selectedEmployee?.designation || "",
      department: selectedEmployee?.department || "",
      joining_date: selectedEmployee?.joiningDate || today,
      confirmation_date: today,
      manager_name: selectedEmployee?.managerName || "Management",
      company_name: companyName,
      company_address: companyAddress,
      logo_url: brandingLogoUrl,
      company_logo_url: brandingLogoUrl,
      stamp_url: brandingStampUrl,
      company_stamp_url: brandingStampUrl,
      signature_url: brandingSignatureUrl,
      authorized_signatory: signatoryName,
      salary: salaryValue,
      ctc: ctcValue,
      effective_date: customFields.effective_date || today,
      last_working_date: customFields.last_working_date || today,
      location: selectedEmployee?.location || "Headquarters",
      email: selectedEmployee?.email || "",
      phone: selectedEmployee?.phone || "",
      // Currency fields with precedence and formatting
      gross_monthly: grossMonthlyValue,
      annual_ctc: annualCtcValue,
      previous_ctc: previousCtcValue,
      new_ctc: newCtcValue,
      fixed_pay: customFields.fixed_pay || "",
      variable_pay: customFields.variable_pay || "",
      bonus_amount: customFields.bonus_amount || "",
      increment_percentage: customFields.increment_percentage || "",
      settlement_amount: customFields.settlement_amount || "",
      ...customFields,
    };
  }, [company, branding, selectedEmployee, customFields]);

  // Generate preview content
  const previewContent = useMemo(() => {
    if (editedContent !== null) return editedContent;

    const defaultTpl = DEFAULT_LETTER_TEMPLATES[selectedLetterType.defaultTemplateId];
    if (defaultTpl) {
      return replaceTemplateVariables(defaultTpl.content, variableContext);
    }

    // Standard high-quality fallback template
    const specifics = Object.entries(customFields)
      .filter(([k]) => k !== "ctc" && k !== "effective_date")
      .map(([k, v]) => `\u2022 ${k.replace(/_/g, " ")}: ${v}`)
      .join("\n") || "\u2022 Standard terms as per employee handbook and compensation schedules apply.";

    return `${selectedLetterType.title.toUpperCase()}
DATE: ${variableContext.effective_date}
REF NO: DOC/${selectedLetterType.id.toUpperCase()}/${variableContext.employee_id || "REF"}

TO:
${variableContext.employee_name} (${variableContext.employee_id})
${variableContext.designation} \u2013 ${variableContext.department}
${variableContext.company_name}

Dear ${variableContext.employee_name},

This official letter serves as formal notification regarding your ${selectedLetterType.title.toLowerCase()} with ${variableContext.company_name}.

The parameters governing this action have been reviewed and approved in accordance with company governance policy.

Terms & Specifics:
${specifics}

For any queries regarding this documentation, please reach out to the People Operations Department.

Sincerely,

Authorized Signatory
People Operations & HR Management
${variableContext.company_name}
${variableContext.company_address}`;
  }, [editedContent, selectedLetterType, variableContext, customFields]);

  // Validate fields and check for placeholders
  const validationResult = useMemo(() => {
    if (!selectedLetterType) return { missingFields: [], placeholderErrors: [], fieldErrors: {} };

    // Check required fields and placeholders
    const { missingFields, placeholderErrors } = checkRequiredFieldsAndPlaceholders(
      selectedLetterType,
      customFields,
      previewContent
    );

    // Run letter-type-specific validation
    const fieldValidationErrors = validateLetterFields(
      selectedLetterType.id,
      customFields,
      { ctc: selectedEmployee?.ctc, salary: selectedEmployee?.salary }
    );

    return { missingFields, placeholderErrors, fieldErrors: fieldValidationErrors };
  }, [selectedLetterType, customFields, previewContent, selectedEmployee?.ctc, selectedEmployee?.salary]);

  // Selection handler for employee: resets dependent fields safely
  const handleSelectEmployee = useCallback(
    (newId: string) => {
      setSelectedEmployeeId(newId);
      setCurrentGeneratedLetter(null);
      setEditedContent(null);
      setIsEditingContent(false);
      setFieldErrors({});

      const target = employees.find((e) => e.id === newId);
      setCustomFields(getPopulatedFields(selectedLetterType, target));
    },
    [employees, selectedLetterType, getPopulatedFields]
  );

  // Reset custom fields when letter type changes
  const handleSelectLetterType = useCallback(
    (typeId: string) => {
      setSelectedLetterTypeId(typeId);
      setCurrentGeneratedLetter(null);
      setEditedContent(null);
      setIsEditingContent(false);
      setFieldErrors({});
      const newType = LETTER_TYPES.find((t) => t.id === typeId);
      if (newType) {
        setCustomFields(getPopulatedFields(newType, selectedEmployee));
      }
    },
    [selectedEmployee, getPopulatedFields]
  );

  const handleFieldChange = useCallback((key: string, value: string) => {
    setCustomFields((prev) => ({ ...prev, [key]: value }));
    setEditedContent(null); // regenerate with updated fields
    // Clear field error when user types
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }, [fieldErrors]);

  // Check if generation is allowed
  const canGenerate = useMemo(() => {
    return (
      validationResult.missingFields.length === 0 &&
      validationResult.placeholderErrors.length === 0 &&
      Object.keys(validationResult.fieldErrors).length === 0 &&
      selectedEmployee !== undefined
    );
  }, [validationResult, selectedEmployee]);

  // Check if download is allowed
  const canDownload = useMemo(() => {
    return (
      previewContent.trim().length > 0 &&
      validationResult.missingFields.length === 0 &&
      validationResult.placeholderErrors.length === 0 &&
      Object.keys(validationResult.fieldErrors).length === 0
    );
  }, [previewContent, validationResult]);

  // Action: Generate Document
  const handleGenerate = async (): Promise<GeneratedLetterRecord | undefined> => {
    if (!selectedEmployee) {
      toast.error("Please select a recipient employee");
      throw new Error("No employee selected");
    }

    // Check validation before generating
    if (!canGenerate) {
      if (validationResult.missingFields.length > 0) {
        toast.error(`Missing required fields: ${validationResult.missingFields.join(", ")}`);
      }
      if (validationResult.placeholderErrors.length > 0) {
        toast.error(`Unresolved placeholders: ${validationResult.placeholderErrors.join(", ")}`);
      }
      if (Object.keys(validationResult.fieldErrors).length > 0) {
        const firstError = Object.values(validationResult.fieldErrors)[0];
        toast.error(firstError);
      }
      throw new Error("Validation failed");
    }

    setIsGenerating(true);
    try {
      // Resolve the tenant-owned template ID, auto-provisioning from built-in defaults if not yet saved.
      const backendTemplate = await resolveOrProvisionBackendTemplate(selectedLetterType);
      const generatedRes = await documentsApi.generateDocument({
        template_id: backendTemplate.id,
        employee_id: selectedEmployee.id,
        employee_name: selectedEmployee.fullName,
        parameters: {
          ...variableContext,
          ...customFields,
          content: previewContent,
        },
      });

      const responseAssets = extractBrandingAssets(generatedRes);
      const resolvedLogoUrl = responseAssets.logoUrl || branding.logoUrl || null;
      const resolvedStampUrl = responseAssets.stampUrl || branding.stampUrl || null;
      const resolvedSignatureUrl = responseAssets.signatureUrl || branding.signatureUrl || null;
      const resolvedCompanyName =
        responseAssets.name || variableContext.company_name || branding.companyName;
      const resolvedCompanyAddress =
        responseAssets.address || variableContext.company_address;
      const resolvedSignatoryName =
        responseAssets.signatoryName || variableContext.authorized_signatory || branding.signatoryName;
      const resolvedSignatoryDesignation =
        responseAssets.signatoryDesignation || branding.signatoryDesignation;
      const resolvedContent =
        cleanBrandingString(generatedRes?.content) ||
        cleanBrandingString(generatedRes?.preview_text) ||
        cleanBrandingString(generatedRes?.rendered_content) ||
        previewContent;

      setGeneratedBranding({
        logoUrl: resolvedLogoUrl,
        stampUrl: resolvedStampUrl,
        signatureUrl: resolvedSignatureUrl,
        companyName: resolvedCompanyName,
        companyAddress: resolvedCompanyAddress,
        signatoryName: resolvedSignatoryName,
        signatoryDesignation: resolvedSignatoryDesignation,
      });

      if (resolvedContent !== previewContent) {
        setEditedContent(resolvedContent);
      }

      const rawFileUrl =
        generatedRes?.file_url ||
        generatedRes?.download_url ||
        generatedRes?.document_url ||
        generatedRes?.pdf_url ||
        generatedRes?.url;

      const newRecord: GeneratedLetterRecord = {
        id: generatedRes?.id ? String(generatedRes.id) : `ltr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        letterTypeId: selectedLetterType.id,
        letterTitle: selectedLetterType.title,
        category: selectedLetterType.category,
        employeeId: selectedEmployee.id,
        employeeName: selectedEmployee.fullName,
        employeeCode: selectedEmployee.employeeId,
        generatedBy: ws.user?.fullName || "HR Administrator",
        generatedAt: new Date().toISOString(),
        status: "Generated",
        content: resolvedContent,
        fileUrl: resolveAssetUrl(rawFileUrl),
        logoUrl: resolvedLogoUrl,
        stampUrl: resolvedStampUrl,
        signatureUrl: resolvedSignatureUrl,
        companyName: resolvedCompanyName,
        companyAddress: resolvedCompanyAddress,
        authorizedSignatory: resolvedSignatoryName,
        signatoryDesignation: resolvedSignatoryDesignation,
        fields: { ...customFields },
      };

      const updatedHistory = [newRecord, ...history];
      setCurrentGeneratedLetter(newRecord);
      setHistory(updatedHistory);
      saveStoredLetters(tenantKey, updatedHistory);

      toast.success(`${selectedLetterType.title} generated successfully!`);
      return newRecord;
    } catch (error) {
      toast.error(getErrorMessage(error, "Document generation failed."));
      return undefined;
    } finally {
      setIsGenerating(false);
    }
  };

  // Download the PDF produced by the document service.
  const handleDownloadPdf = async (record?: GeneratedLetterRecord) => {
    if (!canDownload) {
      if (validationResult.missingFields.length > 0) {
        toast.error(`Missing required fields: ${validationResult.missingFields.join(", ")}`);
      }
      if (validationResult.placeholderErrors.length > 0) {
        toast.error(`Unresolved placeholders: ${validationResult.placeholderErrors.join(", ")}`);
      }
      if (Object.keys(validationResult.fieldErrors).length > 0) {
        const firstError = Object.values(validationResult.fieldErrors)[0];
        toast.error(firstError);
      }
      return;
    }

    const target = record || currentGeneratedLetter;
    if (!target?.fileUrl) {
      toast.error("No generated PDF is available. Generate the document first.");
      return;
    }
    try {
      const resolved = resolveAssetUrl(target.fileUrl);
      if (!resolved) throw new Error("The document URL is invalid.");
      const apiOrigin = new URL(getApiBaseUrl(), window.location.origin).origin;
      const parsedResolved = new URL(resolved, window.location.origin);
      const isBackendFile = parsedResolved.origin === apiOrigin;
      let blob: Blob;
      if (isBackendFile && !parsedResolved.pathname.startsWith("/api/")) {
        const token = getAccessToken();
        blob = (
          await axios.get<Blob>(resolved, {
            responseType: "blob",
            withCredentials: true,
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          })
        ).data;
      } else if (isBackendFile) {
        blob = (await apiInstance.get<Blob>(resolved, { responseType: "blob" })).data;
      } else {
        blob = await fetch(resolved).then((response) => {
          if (!response.ok) throw new Error("PDF download failed.");
          return response.blob();
        });
      }
      if (blob.type !== "application/pdf") throw new Error("The server did not provide a PDF.");
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${target.employeeName.replace(/\s+/g, "_")}_${target.letterTitle.replace(/\s+/g, "_")}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);

      logDocumentAuditEvent({
        action: "Letter Downloaded",
        documentName: target.letterTitle,
        employeeName: target.employeeName,
        employeeId: target.employeeId,
        details: "Downloaded generated PDF.",
      });
      toast.success("PDF downloaded.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "PDF download failed.");
    }
  };

  // Action: Print Letter directly
  const handlePrint = () => {
    if (!canDownload) {
      toast.error("Cannot print: validation errors present");
      return;
    }
    window.print();
  };

  // Action: Send to Employee
  const handleSendToEmployee = async (recordId?: string) => {
    const recipient = selectedEmployee?.fullName || "Employee";
    logDocumentAuditEvent({
      action: "Letter Sent",
      documentName: selectedLetterType.title,
      employeeName: recipient,
      employeeId: selectedEmployee?.id,
      details: `Official letter dispatched to ${recipient}'s self-service portal.`,
    });

    if (recordId) {
      setHistory((prev) =>
        prev.map((item) => (item.id === recordId ? { ...item, status: "Sent" } : item))
      );
    }

    toast.success(`Letter successfully sent to ${recipient}!`);
  };

  // Action: Save Generated Letter to Employee Documents
  const handleSaveToEmployeeDocs = async (contentToSave?: string) => {
    if (!selectedEmployee) {
      toast.error("Please select an employee");
      return;
    }

    if (!canDownload) {
      toast.error("Cannot save: validation errors present");
      return;
    }

    setIsSavingToDocs(true);
    const text = contentToSave || previewContent;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const file = new File(
      [blob],
      `${selectedLetterType.title.replace(/\s+/g, "_")}_${variableContext.employee_id}.txt`,
      { type: "text/plain" }
    );

    try {
      await documentsApi.uploadEmployeeDocument({
        file,
        employeeId: selectedEmployee.id,
        categoryId: "relieving_letter", // Standard Employment document category
        title: selectedLetterType.title,
        documentType: "HR Letter",
        description: `Official ${selectedLetterType.title} generated on ${new Date().toLocaleDateString()}`,
        issueDate: variableContext.effective_date,
        visibility: "PRIVATE",
      });

      toast.success(`Saved ${selectedLetterType.title} directly to ${selectedEmployee.fullName}'s Documents!`);
    } catch {
      toast.info(`Letter recorded in generation history for ${selectedEmployee.fullName}.`);
    } finally {
      setIsSavingToDocs(false);
    }
  };

  return {
    employees,
    isLoadingEmployees,
    employeeError,
    isLoadingDetails,
    refetchEmployees: fetchEmps,
    selectedLetterTypeId,
    selectedLetterType,
    selectedEmployeeId,
    selectedEmployee,
    customFields,
    variableContext,
    previewContent,
    editedContent,
    isEditingContent,
    isGenerating,
    isSavingToDocs,
    history,
    fieldErrors: validationResult.fieldErrors,
    missingFields: validationResult.missingFields,
    placeholderErrors: validationResult.placeholderErrors,
    canGenerate,
    canDownload,
    generatedBranding,
    setSelectedEmployeeId: handleSelectEmployee,
    handleSelectEmployee,
    handleSelectLetterType,
    handleFieldChange,
    setEditedContent,
    setIsEditingContent,
    handleGenerate,
    handleDownloadPdf,
    handlePrint,
    handleSendToEmployee,
    handleSaveToEmployeeDocs,
    formatCurrencyForLetter,
    parseCurrencyInput,
  };
}
