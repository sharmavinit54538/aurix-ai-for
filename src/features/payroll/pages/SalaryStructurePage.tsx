import React, { useState, useEffect } from "react";
import {
  AlertCircle,
  Building,
  CheckCircle2,
  FileSpreadsheet,
  Layers,
  Plus,
  Pencil,
  Search,
  ShieldCheck,
  Trash2,
  FlaskConical,
} from "lucide-react";
import { GlassCard } from "@/components/hrms/Shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatDate } from "@/lib/format";
import { getErrorMessage } from "@/api/utils";
import { compensationApi } from "../api/compensationApi";
import type {
  PayComponent,
  SalaryStructureTemplate,
  ComponentType,
  CalculationMethod,
} from "../types/compensation";
import { toast } from "sonner";

/**
 * Safely formats enum-like strings for display.
 * Handles undefined, null, empty strings, and converts snake_case to Title Case.
 */
function formatLabel(value: unknown, fallback = "Not available"): string {
  if (typeof value !== "string" || !value.trim()) {
    return fallback;
  }
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export default function SalaryStructurePage() {
  const [activeTab, setActiveTab] = useState<"components" | "structures">("components");
  const [loading, setLoading] = useState(false);
  const [backendUnavailable, setBackendUnavailable] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Components Data
  const [components, setComponents] = useState<PayComponent[]>([]);
  const [structures, setStructures] = useState<SalaryStructureTemplate[]>([]);

  // Create Component Modal
  const [componentModalOpen, setComponentModalOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [defaultPercentage, setDefaultPercentage] = useState("");
  const [formulaExpr, setFormulaExpr] = useState("");
  const [formulaResult, setFormulaResult] = useState<number | null>(null);
  const [testingFormula, setTestingFormula] = useState(false);
  const [editingComponent, setEditingComponent] = useState<PayComponent | null>(null);
  const [compType, setCompType] = useState<ComponentType>("earning");
  const [calcMethod, setCalcMethod] = useState<CalculationMethod>("flat");
  const [isTaxable, setIsTaxable] = useState(true);
  const [isStatutory, setIsStatutory] = useState(false);
  const [creatingComponent, setCreatingComponent] = useState(false);
  const [componentToDelete, setComponentToDelete] = useState<PayComponent | null>(null);
  const [deletingComponent, setDeletingComponent] = useState(false);
  const [seedingComponents, setSeedingComponents] = useState(false);
  const [structureModalOpen, setStructureModalOpen] = useState(false);
  const [structureCode, setStructureCode] = useState("");
  const [structureName, setStructureName] = useState("");
  const [structureComponents, setStructureComponents] = useState<string[]>([]);
  const [creatingStructure, setCreatingStructure] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setBackendUnavailable(false);
    setLoadError(null);
    try {
      const [compRes, structRes] = await Promise.all([
        compensationApi.getPayComponents().catch((err) => {
          if (err?.response?.status === 404 || err?.response?.status === 501) {
            setBackendUnavailable(true);
            setLoadError(`Pay components request failed (HTTP ${err.response.status}).`);
            return [];
          }
          throw err;
        }),
        compensationApi.getSalaryStructures().catch((err) => {
          if (err?.response?.status === 404 || err?.response?.status === 501) {
            setBackendUnavailable(true);
            setLoadError(`Salary structures request failed (HTTP ${err.response.status}).`);
            return [];
          }
          throw err;
        }),
      ]);
      setComponents(Array.isArray(compRes) ? compRes : []);
      setStructures(Array.isArray(structRes) ? structRes : []);
    } catch (err: any) {
      const msg = err?.message || "Failed to load salary structure details";
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateComponent = async () => {
    if (!code.trim() || !name.trim()) {
      toast.error("Component code and name are required.");
      return;
    }
    if (calcMethod === "formula" && !formulaExpr.trim()) {
      toast.error("Enter the formula expression before saving.");
      return;
    }
    setCreatingComponent(true);
    try {
      if (editingComponent) {
        await compensationApi.updatePayComponent(editingComponent.id, {
          name: name.trim(),
          type: compType,
          taxable: isTaxable,
          statutory: isStatutory,
          calculation_method: calcMethod,
          default_percentage: defaultPercentage ? Number(defaultPercentage) : null,
          formula_expr: formulaExpr.trim() || null,
        });
        toast.success(`Pay component ${editingComponent.code} updated.`);
      } else {
        await compensationApi.createPayComponent({
          code: code.trim().toUpperCase(),
          name: name.trim(),
          type: compType,
          calculationMethod: calcMethod,
          taxable: isTaxable,
          statutory: isStatutory,
          ...(defaultPercentage ? { defaultPercentage: Number(defaultPercentage) } : {}),
          ...(formulaExpr.trim() ? { formulaExpr: formulaExpr.trim() } : {}),
          effectiveDate: new Date().toISOString(),
        });
        toast.success(`Pay component ${code} created.`);
      }
      setComponentModalOpen(false);
      setEditingComponent(null);
      setCode("");
      setName("");
      setDefaultPercentage("");
      setFormulaExpr("");
      setFormulaResult(null);
      void loadData();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, `Failed to ${editingComponent ? "update" : "create"} pay component.`));
    } finally {
      setCreatingComponent(false);
    }
  };

  const openCreateComponent = () => {
    setEditingComponent(null);
    setCode("");
    setName("");
    setCompType("earning");
    setCalcMethod("flat");
    setIsTaxable(true);
    setIsStatutory(false);
    setDefaultPercentage("");
    setFormulaExpr("");
    setFormulaResult(null);
    setComponentModalOpen(true);
  };

  const openEditComponent = (component: PayComponent) => {
    setEditingComponent(component);
    setCode(component.code);
    setName(component.name);
    setCompType(component.type);
    setCalcMethod(component.calculationMethod);
    setIsTaxable(component.taxable);
    setIsStatutory(component.statutory);
    setDefaultPercentage(component.defaultPercentage == null ? "" : String(component.defaultPercentage));
    setFormulaExpr(component.formulaDescription || "");
    setFormulaResult(null);
    setComponentModalOpen(true);
  };

  const handleTestFormula = async () => {
    if (!formulaExpr.trim()) {
      toast.error("Enter a formula to test.");
      return;
    }
    setTestingFormula(true);
    setFormulaResult(null);
    try {
      const result = await compensationApi.evaluatePayComponentFormula({ formula: formulaExpr.trim() });
      setFormulaResult(result.computed_value);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Unable to evaluate this formula."));
    } finally {
      setTestingFormula(false);
    }
  };

  const handleSeedDefaultComponents = async () => {
    setSeedingComponents(true);
    try {
      const seeded = await compensationApi.seedDefaultPayComponents();
      setComponents(seeded);
      toast.success(`${seeded.length} standard pay components loaded.`);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Unable to seed default pay components."));
    } finally {
      setSeedingComponents(false);
    }
  };

  const handleDeleteComponent = async () => {
    if (!componentToDelete || deletingComponent) return;
    setDeletingComponent(true);
    try {
      await compensationApi.deletePayComponent(componentToDelete.id);
      toast.success(`${componentToDelete.code} deactivated.`);
      setComponentToDelete(null);
      void loadData();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Unable to deactivate this pay component."));
    } finally {
      setDeletingComponent(false);
    }
  };

  const handleCreateStructure = async () => {
    if (!structureCode.trim() || !structureName.trim() || structureComponents.length === 0) {
      toast.error("Enter a code and name, and select at least one pay component.");
      return;
    }
    setCreatingStructure(true);
    try {
      await compensationApi.createSalaryStructure({
        code: structureCode.trim().toUpperCase(),
        name: structureName.trim(),
        effectiveDate: new Date().toISOString(),
        components: components.filter((c) => structureComponents.includes(c.id)).map((c) => ({
          componentId: c.id,
          calculationMethod: c.calculationMethod,
        })),
      });
      toast.success("Salary structure created.");
      setStructureModalOpen(false);
      setStructureCode("");
      setStructureName("");
      setStructureComponents([]);
      void loadData();
    } catch (err: unknown) {
      const data = (err as { response?: { data?: { detail?: string; message?: string } } })?.response?.data;
      toast.error(data?.detail || data?.message || "Failed to create salary structure.");
    } finally {
      setCreatingStructure(false);
    }
  };

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      {/* ── Page Header ─────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border/70 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
              Salary Structures & Component Master
            </h1>
            <Badge
              variant="outline"
              className="text-xs font-semibold border-primary/30 bg-primary/10 text-primary"
            >
              Compensation Architecture
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Configure pay components, define statutory eligibility formulas, and maintain corporate CTC templates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={openCreateComponent}
            className="h-8 gap-1.5 text-xs rounded-xl"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Pay Component</span>
          </Button>
          {components.length === 0 ? (
            <Button size="sm" variant="outline" onClick={() => void handleSeedDefaultComponents()} disabled={seedingComponents || loading} className="h-8 gap-1.5 text-xs rounded-xl">
              <Layers className="h-3.5 w-3.5" />
              <span>{seedingComponents ? "Seeding..." : "Seed Default Components"}</span>
            </Button>
          ) : null}
          <Button size="sm" variant="outline" onClick={() => setStructureModalOpen(true)} className="h-8 gap-1.5 text-xs rounded-xl">
            <Plus className="h-3.5 w-3.5" /> New Salary Structure
          </Button>
        </div>
      </div>

      {/* ── Backend Unavailable Banner ───────────────────────────────── */}
      {backendUnavailable && (
        <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle className="font-semibold text-sm">
            Salary structure data unavailable
          </AlertTitle>
          <AlertDescription className="text-xs mt-1 space-y-1">
            <p>
              {loadError}
            </p>
            <p className="font-mono text-[11px] opacity-80">
              Retry or contact your administrator if the error persists.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {loadError && !backendUnavailable && (
        <Alert variant="destructive" className="rounded-2xl text-xs">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle className="text-xs font-semibold">Failed to load salary structure details</AlertTitle>
          <AlertDescription className="text-xs flex items-center justify-between">
            <span>{loadError}</span>
            <Button size="sm" variant="outline" onClick={() => void loadData()} className="h-7 text-xs rounded-xl">
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* ── Tabs ────────────────────────────────────────────────────── */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as any)}
        className="space-y-4"
      >
        <TabsList className="bg-muted/50 p-1 rounded-2xl border border-border/60">
          <TabsTrigger value="components" className="rounded-xl text-xs">
            Pay Component Master ({components.length})
          </TabsTrigger>
          <TabsTrigger value="structures" className="rounded-xl text-xs">
            Salary Structure Templates ({structures.length})
          </TabsTrigger>
        </TabsList>

        {/* ── TAB 1: PAY COMPONENTS ─────────────────────────────────── */}
        <TabsContent value="components">
          <GlassCard className="overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 text-muted-foreground border-b border-border/70 uppercase tracking-wider text-[11px] font-semibold">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Component Name</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Calculation Method</th>
                    <th className="px-4 py-3">Taxable</th>
                    <th className="px-4 py-3">Statutory</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Effective Date</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {components.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-12 text-center text-muted-foreground">
                        <Layers className="h-8 w-8 mx-auto mb-2 text-muted-foreground/60" />
                        <p className="font-semibold text-foreground text-sm">No Pay Components Found</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {backendUnavailable
                            ? loadError
                            : "Click 'New Pay Component' to create your first earning or deduction."}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    components.map((c) => (
                      <tr key={c.id} className="hover:bg-muted/40 transition-colors">
                        <td className="px-4 py-3 font-mono font-semibold text-foreground">{c.code || "—"}</td>
                        <td className="px-4 py-3 font-medium text-foreground">{c.name || "—"}</td>
                        <td className="px-4 py-3 capitalize">
                          <Badge variant="outline" className="text-[10px]">
                            {formatLabel(c.type)}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px]">
                          {formatLabel(c.calculationMethod)}
                        </td>
                        <td className="px-4 py-3">{c.taxable ? "Yes" : "Exempt"}</td>
                        <td className="px-4 py-3">{c.statutory ? "Statutory" : "Standard"}</td>
                        <td className="px-4 py-3">
                          {c.isActive ? (
                            <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30">
                              Active
                            </Badge>
                          ) : (
                            <Badge variant="secondary">Inactive</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{c.effectiveDate ? formatDate(c.effectiveDate) : "—"}</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1.5">
                            <Button variant="outline" size="sm" onClick={() => openEditComponent(c)} className="h-7 gap-1 px-2 text-[11px]">
                              <Pencil className="h-3 w-3" /> Edit
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => setComponentToDelete(c)} className="h-7 gap-1 px-2 text-[11px] text-destructive hover:text-destructive">
                              <Trash2 className="h-3 w-3" /> Deactivate
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </GlassCard>
        </TabsContent>

        {/* ── TAB 2: SALARY STRUCTURE TEMPLATES ──────────────────────── */}
        <TabsContent value="structures">
          <GlassCard className="overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 text-muted-foreground border-b border-border/70 uppercase tracking-wider text-[11px] font-semibold">
                  <tr>
                    <th className="px-4 py-3">Template Code</th>
                    <th className="px-4 py-3">Structure Name</th>
                    <th className="px-4 py-3">Components Configured</th>
                    <th className="px-4 py-3">Assigned Employees</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Created Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {structures.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                        <FileSpreadsheet className="h-8 w-8 mx-auto mb-2 text-muted-foreground/60" />
                        <p className="font-semibold text-foreground text-sm">No Salary Structures Defined</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {backendUnavailable
                            ? loadError
                            : "Define salary structure templates to assign standard compensation packages to employees."}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    structures.map((s) => (
                      <tr key={s.id} className="hover:bg-muted/40 transition-colors">
                        <td className="px-4 py-3 font-mono font-semibold text-foreground">{s.code || "—"}</td>
                        <td className="px-4 py-3 font-medium text-foreground">{s.name || "—"}</td>
                        <td className="px-4 py-3 font-mono">{Array.isArray(s.components) ? s.components.length : 0}</td>
                        <td className="px-4 py-3 font-mono">{typeof s.assignedEmployeesCount === "number" ? s.assignedEmployeesCount : 0}</td>
                        <td className="px-4 py-3">
                          {s.isActive ? (
                            <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30">
                              Active
                            </Badge>
                          ) : (
                            <Badge variant="secondary">Draft</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{s.createdAt ? formatDate(s.createdAt) : "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </GlassCard>
        </TabsContent>
      </Tabs>

      {/* ── Create Component Modal ──────────────────────────────────── */}
      <Dialog open={componentModalOpen} onOpenChange={setComponentModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">{editingComponent ? "Edit Pay Component" : "Create Pay Component"}</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Define a new earning, deduction, or statutory contribution component for salary structures.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <label className="font-semibold text-foreground">Component Code *</label>
              <Input
                id="comp-code-input"
                placeholder="e.g. BASIC, HRA, SPECIAL_ALLOW"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                disabled={Boolean(editingComponent)}
                className="mt-1 h-8 rounded-lg text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-foreground">Component Name *</label>
              <Input
                id="comp-name-input"
                placeholder="e.g. Basic Salary"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 h-8 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-foreground">Component Type</label>
              <select
                value={compType}
                onChange={(e) => setCompType(e.target.value as ComponentType)}
                className="mt-1 w-full rounded-lg border border-input bg-background/80 px-2 py-1.5 text-xs"
              >
                <option value="earning">Earning</option>
                <option value="deduction">Deduction</option>
                <option value="employer_contribution">Employer Contribution</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-foreground">Calculation Method</label>
              <select
                value={calcMethod}
                onChange={(e) => setCalcMethod(e.target.value as CalculationMethod)}
                className="mt-1 w-full rounded-lg border border-input bg-background/80 px-2 py-1.5 text-xs"
              >
                <option value="flat">Flat Fixed Amount</option>
                <option value="percentage_of_basic">% of Basic</option>
                <option value="percentage_of_ctc">% of CTC</option>
                <option value="formula">Custom Rule Formula</option>
              </select>
            </div>
            {calcMethod === "percentage_of_basic" || calcMethod === "percentage_of_ctc" ? (
              <div>
                <label className="font-semibold text-foreground">Default Percentage</label>
                <Input type="number" min="0" step="0.01" value={defaultPercentage} onChange={(e) => setDefaultPercentage(e.target.value)} className="mt-1 h-8 rounded-lg text-xs" placeholder="e.g. 40" />
              </div>
            ) : null}
            {calcMethod === "formula" ? (
              <div className="space-y-2">
                <label className="font-semibold text-foreground">Formula Expression *</label>
                <Input value={formulaExpr} onChange={(e) => { setFormulaExpr(e.target.value); setFormulaResult(null); }} className="h-8 rounded-lg font-mono text-xs" placeholder="e.g. basic * 0.40" />
                <Button type="button" variant="outline" size="sm" onClick={() => void handleTestFormula()} disabled={testingFormula || !formulaExpr.trim()} className="h-8 gap-1.5 text-xs">
                  <FlaskConical className="h-3.5 w-3.5" />
                  {testingFormula ? "Testing..." : "Test Formula"}
                </Button>
                {formulaResult !== null ? <p role="status" className="text-xs text-emerald-600 dark:text-emerald-400">Preview result: {formulaResult.toLocaleString("en-IN")}</p> : null}
              </div>
            ) : null}
            <div className="flex items-center gap-4 pt-1">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isTaxable}
                  onChange={(e) => setIsTaxable(e.target.checked)}
                  className="rounded border-input"
                />
                <span>Taxable Income</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isStatutory}
                  onChange={(e) => setIsStatutory(e.target.checked)}
                  className="rounded border-input"
                />
                <span>Statutory Component</span>
              </label>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => { setComponentModalOpen(false); setEditingComponent(null); }}
              className="rounded-xl text-xs"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={creatingComponent}
              onClick={handleCreateComponent}
              className="rounded-xl text-xs"
            >
              {creatingComponent ? (editingComponent ? "Saving..." : "Creating...") : (editingComponent ? "Save Changes" : "Save Component")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(componentToDelete)} onOpenChange={(open) => { if (!open && !deletingComponent) setComponentToDelete(null); }}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>Deactivate Pay Component?</DialogTitle>
            <DialogDescription>
              {componentToDelete ? `${componentToDelete.code} — ${componentToDelete.name} will be deactivated and unavailable for new salary structures.` : "This pay component will be deactivated."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setComponentToDelete(null)} disabled={deletingComponent}>Cancel</Button>
            <Button variant="destructive" onClick={() => void handleDeleteComponent()} disabled={deletingComponent}>
              {deletingComponent ? "Deactivating..." : "Confirm Deactivation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={structureModalOpen} onOpenChange={setStructureModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader><DialogTitle>Create Salary Structure</DialogTitle><DialogDescription>Select the pay components for this template.</DialogDescription></DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <Input aria-label="Structure code" placeholder="Structure code" value={structureCode} onChange={(e) => setStructureCode(e.target.value.toUpperCase())} />
            <Input aria-label="Structure name" placeholder="Structure name" value={structureName} onChange={(e) => setStructureName(e.target.value)} />
            <div className="max-h-48 overflow-y-auto space-y-2">
              {components.map((component) => (
                <label key={component.id} className="flex items-center gap-2">
                  <input type="checkbox" checked={structureComponents.includes(component.id)} onChange={(e) => setStructureComponents((current) => e.target.checked ? [...current, component.id] : current.filter((id) => id !== component.id))} />
                  {component.code} — {component.name}
                </label>
              ))}
            </div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setStructureModalOpen(false)}>Cancel</Button><Button disabled={creatingStructure} onClick={handleCreateStructure}>{creatingStructure ? "Creating..." : "Create Structure"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
