import { useState, useEffect, useCallback } from "react";
import { FilePlus2, FileText, Download, Wand2, Loader2 } from "lucide-react";
import { AIHero } from "@/components/aurix/AIModule";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import apiInstance from "@/api/apiInstance";
import { documentsApi } from "@/features/documents/api/documentsApi";
import type { DocumentTemplate } from "@/features/documents/lib/types";
import { toast } from "sonner";

export default function DocumentGeneratorPage() {
  const [employees, setEmployees] = useState<Array<{ id: string; name: string; role: string }>>([]);
  const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedEmpId, setSelectedEmpId] = useState<string>("");
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [generating, setGenerating] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);

  // Fetch live employees
  const fetchEmployees = useCallback(async () => {
    try {
      const res = await apiInstance.get("/api/v1/employees");
      const raw = res.data?.data ?? res.data;
      const items = raw?.items ?? (Array.isArray(raw) ? raw : []);
      setEmployees(
          items.map((e: any) => ({
            id: String(e.id || e.employee_id || ""),
            name: e.full_name || e.fullName || e.name || "",
            role: e.designation || e.role || "",
          }))
      );
    } catch (err) {
      setEmployees([]);
      setLoadError(err instanceof Error ? err.message : "Unable to load employees");
    }
  }, []);

  useEffect(() => {
    fetchEmployees();
  }, [fetchEmployees]);

  useEffect(() => {
    documentsApi.listTemplates().then((items) => {
      const active = items.filter((item) => item.isActive);
      setTemplates(active);
      setSelectedTemplate((current) => current || active[0]?.id || "");
    }).catch((err) => {
      setTemplates([]);
      setLoadError(err instanceof Error ? err.message : "Unable to load document templates");
    });
  }, []);

  const handleSelectEmployee = (empId: string) => {
    setSelectedEmpId(empId);
    const emp = employees.find((e) => e.id === empId);
    if (emp) {
      setName(emp.name);
      setRole(emp.role);
    }
  };

  async function generate() {
    if (!selectedTemplate || !selectedEmpId) {
      toast.error("Please select a template and employee");
      return;
    }
    const template = templates.find((item) => item.id === selectedTemplate);
    if (!template) return;
    setGenerating(true);
    setDraft(null);
    try {
      const result = await documentsApi.generateFromTemplate(selectedTemplate, {
        employee_id: selectedEmpId || undefined,
        parameters: { employee_name: name.trim(), role: role.trim() },
      });
      if (typeof result.content !== "string" || !result.content.trim()) {
        throw new Error("The server did not return a document preview");
      }
      setDraft(result.content);
      toast.success(`${template.title} generated`);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Failed to generate document via AI";
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  }

  function handleDownload() {
    if (!draft) return;
    const t = templates.find((x) => x.id === selectedTemplate);
    const filename = `${name.replace(/\s+/g, "_")}_${t?.id || "document"}.txt`;
    const blob = new Blob([draft], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded ${filename}`);
  }

  return (
    <div>
      <AIHero
        icon={FilePlus2}
        eyebrow="AI Document Generator"
        title="Draft HR documents in seconds"
        description="Generate reviewed HR document drafts from company templates."
        lastAnalysis="Document template service"
      />
      {loadError && <p role="alert" className="m-4 rounded-xl border border-destructive/30 p-3 text-sm text-destructive">{loadError}</p>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
            <div className="mb-3 text-sm font-semibold">Select template</div>
            <div className="grid grid-cols-1 gap-2">
              {templates.map((t) => {
                const active = selectedTemplate === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setSelectedTemplate(t.id)}
                    className={`relative flex items-center gap-3 overflow-hidden rounded-xl border p-3 text-left text-sm transition-colors ${
                      active ? "border-foreground/30 bg-accent" : "border-border bg-background/40 hover:bg-accent/60"
                    }`}
                  >
                    <span className="relative grid h-8 w-8 place-items-center rounded-lg bg-accent">
                      <FileText className="h-4 w-4" />
                    </span>
                    <span className="relative font-medium">{t.title}</span>
                  </button>
                );
              })}
              {templates.length === 0 && <p className="text-sm text-muted-foreground">No active templates are available.</p>}
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
            <div className="mb-3 text-sm font-semibold">Recipient</div>
            <div className="space-y-3">
              {employees.length > 0 && (
                <div>
                  <Label className="text-xs">Select from Active Employees</Label>
                  <Select value={selectedEmpId} onValueChange={handleSelectEmployee}>
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder="Choose an employee..." />
                    </SelectTrigger>
                    <SelectContent>
                      {employees.map((e) => (
                        <SelectItem key={e.id} value={e.id}>
                          {e.name} ({e.role})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div>
                <Label className="text-xs">Full name</Label>
                <Input
                  placeholder="Enter employee full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Role</Label>
                <Input
                  placeholder="Enter role or designation"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                />
              </div>
              <Button
                onClick={generate}
                disabled={generating || !selectedEmpId || !selectedTemplate}
                className="w-full gap-1.5 bg-gradient-brand text-brand-foreground hover:opacity-90"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Generating...
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" /> Generate with AI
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
              <Button
                variant="outline"
                size="sm"
                disabled={!draft}
                onClick={handleDownload}
                className="gap-1.5"
              >
                <Download className="h-3.5 w-3.5" /> Download
              </Button>
            </div>
            <div className="flex-1 overflow-auto p-6">
              {draft ? (
                <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-foreground bg-muted/20 p-4 rounded-xl border border-border/50">
                  {draft}
                </pre>
              ) : (
                <div className="grid h-full place-items-center text-center text-sm text-muted-foreground">
                  <div>
                    <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-xl bg-accent">
                      <FileText className="h-5 w-5" />
                    </div>
                    Select an employee, choose a template and click{" "}
                    <span className="font-medium text-foreground">Generate with AI</span> to draft a document.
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
