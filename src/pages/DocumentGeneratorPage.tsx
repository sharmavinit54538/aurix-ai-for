import { useState, useEffect, useCallback, useMemo } from "react";
import {
  FileText,
  Download,
  Wand2,
  Loader2,
  Copy,
  Check,
  Pencil,
  Eye,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { documentsApi } from "@/features/documents/api/documentsApi";
import { BrandedDocumentLayout } from "@/features/documents/components/letters/BrandedDocumentLayout";
import { useCompanyBranding } from "@/features/documents/hooks/useCompanyBranding";
import { extractBrandingAssets } from "@/lib/company-branding";
import {
  DEFAULT_LETTER_TEMPLATES,
  replaceTemplateVariables,
} from "@/features/documents/lib/letterTemplates";
import type { DocumentTemplate } from "@/features/documents/lib/types";
import { useAurix } from "@/lib/aurix-store";
import { toast } from "sonner";

type DirectoryEmployee = Awaited<ReturnType<typeof documentsApi.getEmployees>>[number];

const BASE_PARAM_KEYS = new Set([
  "employee_name",
  "employee_id",
  "designation",
  "role",
  "department",
  "company_name",
  "company_address",
  "email",
  "phone",
  "location",
  "manager_name",
]);

function getSeedTemplates(): DocumentTemplate[] {
  return Object.entries(DEFAULT_LETTER_TEMPLATES).map(([id, tpl], idx) => ({
    id,
    title: tpl.title,
    category: "HR Templates",
    code: `TPL-${100 + idx}`,
    content: tpl.content,
    variables: [],
    isActive: true,
    isDefault: true,
    createdAt: new Date().toISOString(),
  }));
}

function extractTemplateKeys(template?: DocumentTemplate): string[] {
  if (!template) return [];
  const keys = new Set<string>(template.variables || []);
  const matches = template.content.matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g);
  for (const m of matches) {
    if (m[1]) keys.add(m[1]);
  }
  return Array.from(keys).filter((k) => !BASE_PARAM_KEYS.has(k));
}

function formatParamLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export default function DocumentGeneratorPage() {
  const { company, user } = useAurix();
  const branding = useCompanyBranding();
  const [employees, setEmployees] = useState<DirectoryEmployee[]>([]);
  const [templates, setTemplates] = useState<DocumentTemplate[]>(() => getSeedTemplates());
  const [backendTemplateIds, setBackendTemplateIds] = useState<Set<string>>(() => new Set());
  const [selectedEmpId, setSelectedEmpId] = useState<string>("");
  const [selectedTemplate, setSelectedTemplate] = useState<string>(() => getSeedTemplates()[0]?.id || "");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [department, setDepartment] = useState("");
  const [extraParams, setExtraParams] = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [draftBranding, setDraftBranding] = useState<{
    logoUrl?: string | null;
    stampUrl?: string | null;
    signatureUrl?: string | null;
    companyName?: string;
    signatoryName?: string;
  } | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadData = useCallback(async () => {
    const [empsResult, tplsResult] = await Promise.allSettled([
      documentsApi.getEmployees(),
      documentsApi.listTemplates(),
    ]);

    if (empsResult.status === "fulfilled") {
      setEmployees(empsResult.value);
    }

    if (tplsResult.status === "fulfilled") {
      const remoteActive = tplsResult.value.filter((item) => item.isActive);
      setBackendTemplateIds(new Set(remoteActive.map((item) => item.id)));
      const seed = getSeedTemplates();
      const remoteIds = new Set(remoteActive.map((item) => item.id));
      const merged = [...remoteActive, ...seed.filter((s) => !remoteIds.has(s.id))];
      setTemplates(merged);
      setSelectedTemplate((current) =>
        merged.some((item) => item.id === current) ? current : merged[0]?.id || "",
      );
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeTemplate = useMemo(
    () => templates.find((item) => item.id === selectedTemplate),
    [templates, selectedTemplate],
  );

  const activeEmployee = useMemo(
    () => employees.find((emp) => emp.id === selectedEmpId),
    [employees, selectedEmpId],
  );

  const dynamicKeys = useMemo(() => extractTemplateKeys(activeTemplate), [activeTemplate]);

  const companyName =
    (company?.name && company.name !== "Workspace" ? company.name : "") ||
    branding.companyName ||
    user?.companyName ||
    user?.company_name ||
    "OFC360";
  const companyAddress =
    [
      company?.address || branding.address,
      company?.city || branding.city,
      company?.state || branding.state,
      company?.country || branding.country,
    ]
      .filter(Boolean)
      .join(", ") || `${companyName} Corporate Office`;

  const handleSelectEmployee = (empId: string) => {
    setSelectedEmpId(empId);
    setDraft(null);
    setIsEditing(false);
    const emp = employees.find((e) => e.id === empId);
    if (emp) {
      setName(emp.fullName);
      setRole(emp.designation);
      setDepartment(emp.department);
      setExtraParams((prev) => ({
        ...prev,
        joining_date: emp.joiningDate || prev.joining_date || "",
        ctc: emp.ctc || prev.ctc || "",
        salary: emp.salary || prev.salary || "",
        effective_date: prev.effective_date || new Date().toISOString().split("T")[0],
      }));
    }
  };

  async function generate() {
    if (!activeTemplate) {
      toast.error("Please select a template");
      return;
    }
    if (!name.trim()) {
      toast.error("Please select an employee or enter a recipient name");
      return;
    }

    setGenerating(true);
    setDraft(null);
    setIsEditing(false);

    const today = new Date().toISOString().split("T")[0];
    const parameters: Record<string, string> = {
      employee_name: name.trim(),
      employee_id: activeEmployee?.employeeId || selectedEmpId || "EMP-001",
      designation: role.trim() || "Employee",
      role: role.trim() || "Employee",
      department: department.trim() || "Operations",
      company_name: companyName,
      company_address: companyAddress,
      logo_url: branding.logoUrl || "",
      company_logo_url: branding.logoUrl || "",
      stamp_url: branding.stampUrl || "",
      company_stamp_url: branding.stampUrl || "",
      signature_url: branding.signatureUrl || "",
      authorized_signatory: branding.signatoryName || "Authorized Signatory",
      email: activeEmployee?.email || "",
      phone: activeEmployee?.phone || "",
      location: activeEmployee?.location || company?.city || "Corporate Office",
      manager_name: activeEmployee?.managerName || "Management",
      joining_date: activeEmployee?.joiningDate || today,
      effective_date: today,
      probation_months: "6",
      ...extraParams,
    };

    try {
      let generatedText = "";
      let nextDraftBranding: typeof draftBranding = {
        logoUrl: branding.logoUrl,
        stampUrl: branding.stampUrl,
        signatureUrl: branding.signatureUrl,
        companyName,
        signatoryName: branding.signatoryName,
      };
      if (backendTemplateIds.has(activeTemplate.id)) {
        try {
          const result = (await documentsApi.generateFromTemplate(activeTemplate.id, {
            employee_id: selectedEmpId || undefined,
            parameters,
          })) as Record<string, unknown>;
          const responseAssets = extractBrandingAssets(result);
          nextDraftBranding = {
            logoUrl: responseAssets.logoUrl || branding.logoUrl,
            stampUrl: responseAssets.stampUrl || branding.stampUrl,
            signatureUrl: responseAssets.signatureUrl || branding.signatureUrl,
            companyName: responseAssets.name || companyName,
            signatoryName: responseAssets.signatoryName || branding.signatoryName,
          };
          const candidate =
            result?.content ??
            result?.preview_text ??
            result?.rendered_content ??
            result?.document;
          if (typeof candidate === "string" && candidate.trim()) {
            generatedText = candidate;
          }
        } catch {
          // Fall back to local template variable rendering when backend template rendering is unavailable
        }
      }

      if (!generatedText) {
        generatedText = replaceTemplateVariables(activeTemplate.content, parameters);
      }

      if (!generatedText.trim()) {
        throw new Error("Could not render document content from the selected template");
      }

      setDraftBranding(nextDraftBranding);
      setDraft(generatedText);
      toast.success(`${activeTemplate.title} draft generated`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to generate document";
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  }

  async function handleCopy() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      toast.success("Draft copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Unable to copy to clipboard");
    }
  }

  function handleDownload() {
    if (!draft) return;
    const safeName = (name.trim() || "document").replace(/\s+/g, "_");
    const filename = `${safeName}_${activeTemplate?.id || "document"}.txt`;
    const blob = new Blob([draft], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded ${filename}`);
  }

  return (
    <div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
            <div className="mb-3 text-sm font-semibold">Select template</div>
            <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto pr-1">
              {templates.map((t) => {
                const active = selectedTemplate === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTemplate(t.id);
                      setDraft(null);
                      setIsEditing(false);
                    }}
                    className={`relative flex items-center gap-3 overflow-hidden rounded-xl border p-3 text-left text-sm transition-colors cursor-pointer ${
                      active
                        ? "border-primary/50 bg-accent"
                        : "border-border bg-background/40 hover:bg-accent/60"
                    }`}
                  >
                    <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent">
                      <FileText className="h-4 w-4" />
                    </span>
                    <span className="relative truncate font-medium">{t.title}</span>
                  </button>
                );
              })}
              {templates.length === 0 && (
                <p className="text-sm text-muted-foreground">No active templates are available.</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
            <div className="mb-3 text-sm font-semibold">Recipient &amp; Details</div>
            <div className="space-y-3">
              {employees.length > 0 && (
                <div>
                  <Label className="text-xs">Select from Active Employees</Label>
                  <Select value={selectedEmpId} onValueChange={handleSelectEmployee}>
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder="Choose an employee (or type below)..." />
                    </SelectTrigger>
                    <SelectContent>
                      {employees.map((e) => (
                        <SelectItem key={e.id} value={e.id}>
                          {e.fullName} {e.designation ? `(${e.designation})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div>
                <Label className="text-xs">Full name *</Label>
                <Input
                  className="mt-1"
                  placeholder="Enter recipient full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">Role / Designation</Label>
                  <Input
                    className="mt-1"
                    placeholder="e.g. Software Engineer"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Department</Label>
                  <Input
                    className="mt-1"
                    placeholder="e.g. Engineering"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                  />
                </div>
              </div>

              {dynamicKeys.length > 0 && (
                <div className="space-y-2 border-t border-border/60 pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Template Fields
                  </div>
                  {dynamicKeys.map((key) => (
                    <div key={key}>
                      <Label className="text-xs">{formatParamLabel(key)}</Label>
                      <Input
                        className="mt-1"
                        type={key.includes("date") ? "date" : "text"}
                        placeholder={`Enter ${formatParamLabel(key).toLowerCase()}`}
                        value={
                          extraParams[key] ??
                          (key === "effective_date" ? new Date().toISOString().split("T")[0] : "")
                        }
                        onChange={(e) =>
                          setExtraParams((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                      />
                    </div>
                  ))}
                </div>
              )}

              <Button
                type="button"
                onClick={generate}
                disabled={generating || !selectedTemplate || !name.trim()}
                className="w-full gap-1.5 bg-gradient-brand text-brand-foreground hover:opacity-90"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Generating...
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" /> Generate draft
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="flex h-[560px] flex-col rounded-2xl border border-border bg-card/60 backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-border p-4">
              <div className="text-sm font-semibold">Preview</div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!draft}
                  onClick={() => setIsEditing((prev) => !prev)}
                  className="gap-1.5"
                >
                  {isEditing ? (
                    <>
                      <Eye className="h-3.5 w-3.5" /> View
                    </>
                  ) : (
                    <>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!draft}
                  onClick={handleCopy}
                  className="gap-1.5"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!draft}
                  onClick={handleDownload}
                  className="gap-1.5"
                >
                  <Download className="h-3.5 w-3.5" /> Download draft
                </Button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-6">
              {draft ? (
                isEditing ? (
                  <Textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    className="h-full min-h-[440px] resize-none font-mono text-xs leading-relaxed"
                  />
                ) : (
                  <BrandedDocumentLayout
                    companyName={draftBranding?.companyName || companyName}
                    companyAddress={companyAddress.split(",")[0]?.trim()}
                    companyCity={branding.city}
                    companyState={branding.state}
                    companyCountry={branding.country}
                    companyPhone={branding.phone}
                    companyEmail={branding.email}
                    companyWebsite={branding.website}
                    logoUrl={draftBranding?.logoUrl ?? branding.logoUrl}
                    signatoryName={draftBranding?.signatoryName || branding.signatoryName}
                    signatoryDesignation={branding.signatoryDesignation}
                    stampUrl={draftBranding?.stampUrl ?? branding.stampUrl}
                    signatureUrl={draftBranding?.signatureUrl ?? branding.signatureUrl}
                    showStamp={true}
                    showSignature={true}
                    showSignatoryBlock={true}
                  >
                    {draft}
                  </BrandedDocumentLayout>
                )
              ) : (
                <div className="grid h-full place-items-center text-center text-sm text-muted-foreground">
                  <div>
                    <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-xl bg-accent">
                      <FileText className="h-5 w-5" />
                    </div>
                    Select a template, enter or choose a recipient, and click{" "}
                    <span className="font-medium text-foreground">Generate draft</span> to create a document.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
