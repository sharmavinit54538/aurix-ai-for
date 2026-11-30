import React, { useState, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import {
  Building2,
  User,
  ShieldCheck,
  Bell,
  CreditCard,
  AlertTriangle,
} from "lucide-react";
import { useAurix } from "@/lib/aurix-store";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  resolveRbacRole,
  canAccessSection,
  canEditSection,
  getRbacRoleLabel,
  type SettingsSectionKey,
  type RbacRole,
} from "../types";
import { AccessDeniedView } from "./AccessDeniedView";

const CompanySection = React.lazy(() =>
  import("./sections/CompanySection").then((m) => ({ default: m.CompanySection }))
);
const MyProfileSection = React.lazy(() =>
  import("./sections/MyProfileSection").then((m) => ({ default: m.MyProfileSection }))
);
const SecuritySection = React.lazy(() =>
  import("./sections/SecuritySection").then((m) => ({ default: m.SecuritySection }))
);
const EmployeesSection = React.lazy(() =>
  import("./sections/EmployeesSection").then((m) => ({ default: m.EmployeesSection }))
);
const AttendanceSection = React.lazy(() =>
  import("./sections/AttendanceSection").then((m) => ({ default: m.AttendanceSection }))
);
const LeaveSection = React.lazy(() =>
  import("./sections/LeaveSection").then((m) => ({ default: m.LeaveSection }))
);
const PayrollSection = React.lazy(() =>
  import("./sections/PayrollSection").then((m) => ({ default: m.PayrollSection }))
);
const DocumentsSection = React.lazy(() =>
  import("./sections/DocumentsSection").then((m) => ({ default: m.DocumentsSection }))
);
const AssetsSection = React.lazy(() =>
  import("./sections/AssetsSection").then((m) => ({ default: m.AssetsSection }))
);
const NotificationsSection = React.lazy(() =>
  import("./sections/NotificationsSection").then((m) => ({ default: m.NotificationsSection }))
);

interface SettingsCardMeta {
  id: SettingsSectionKey;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
}

const SETTINGS_CARDS: SettingsCardMeta[] = [
  {
    id: "company",
    label: "Company",
    description:
      "Manage organization identity, brand logo, legal address, contact details, and default operating currency.",
    icon: Building2,
    color: "from-blue-500/20 to-indigo-500/20 text-blue-400 border-blue-500/30",
  },
  {
    id: "profile",
    label: "My Profile",
    description:
      "View and update personal details, profile avatar, account email, phone number, and password security.",
    icon: User,
    color: "from-indigo-500/20 to-violet-500/20 text-indigo-400 border-indigo-500/30",
  },
  {
    id: "security",
    label: "Security & MFA",
    description:
      "Manage multi-factor authentication (MFA), authenticator verification, and account security posture.",
    icon: ShieldCheck,
    color: "from-emerald-500/20 to-teal-500/20 text-emerald-400 border-emerald-500/30",
  },
  {
    id: "notifications",
    label: "Notifications",
    description: "Manage your personal notification and alert preferences.",
    icon: Bell,
    color: "from-blue-500/20 to-indigo-500/20 text-blue-400 border-blue-500/30",
  },
];

interface SettingsLayoutProps {
  initialSection?: SettingsSectionKey | null;
  onSectionChange?: (section?: SettingsSectionKey | null) => void;
}

export function SettingsLayout({ initialSection, onSectionChange }: SettingsLayoutProps) {
  const ws = useAurix();
  const userRole: RbacRole = resolveRbacRole(ws.user?.role);

  const [activeSection, setActiveSection] = useState<SettingsSectionKey | null>(() => {
    if (initialSection && canAccessSection(userRole, initialSection)) {
      return initialSection;
    }
    return null;
  });

  // Unsaved changes state
  const [isCurrentFormDirty, setIsCurrentFormDirty] = useState(false);
  const [pendingSectionSwitch, setPendingSectionSwitch] = useState<SettingsSectionKey | null>(null);
  const [confirmSwitchOpen, setConfirmSwitchOpen] = useState(false);

  useEffect(() => {
    if (initialSection) {
      if (canAccessSection(userRole, initialSection)) {
        setActiveSection(initialSection);
      }
    } else {
      setActiveSection(null);
    }
  }, [initialSection, userRole]);

  const handleSelectSection = (key: SettingsSectionKey | null) => {
    if (key === activeSection) return;

    if (isCurrentFormDirty) {
      setPendingSectionSwitch(key);
      setConfirmSwitchOpen(true);
      return;
    }

    setActiveSection(key);
    setIsCurrentFormDirty(false);
    onSectionChange?.(key);
  };

  const handleConfirmSwitch = () => {
    setActiveSection(pendingSectionSwitch);
    setIsCurrentFormDirty(false);
    onSectionChange?.(pendingSectionSwitch);
    setPendingSectionSwitch(null);
    setConfirmSwitchOpen(false);
  };

  const currentCardMeta = activeSection
    ? SETTINGS_CARDS.find((c) => c.id === activeSection) || SETTINGS_CARDS[0]
    : null;
  const isAccessible = activeSection ? canAccessSection(userRole, activeSection) : true;
  const canEdit = activeSection ? canEditSection(userRole, activeSection) : false;

  return (
    <div className="space-y-6">
      {/* ── 1. SETTINGS HUB VIEW (WORKFORCE STYLE) ───────────────────── */}
      {!activeSection ? (
        <div className="space-y-6">

          {/* Grid of Module Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 max-w-4xl">
            {SETTINGS_CARDS.filter((card) => canAccessSection(userRole, card.id)).map((card) => {
              const Icon = card.icon;
              const accessible = canAccessSection(userRole, card.id);
              const editable = canEditSection(userRole, card.id);

              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => handleSelectSection(card.id)}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl transition-all duration-200 hover:-translate-y-1 hover:border-foreground/30 hover:shadow-xl hover:bg-accent/40 text-left cursor-pointer"
                >
                  <div className="flex items-start gap-4">
                    <div
                      className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br border ${card.color} transition-transform duration-200 group-hover:scale-105`}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-base font-semibold tracking-tight text-foreground transition-colors group-hover:text-primary">
                          {card.label}
                        </h3>
                        <div className="flex items-center gap-1.5">
                          {!accessible ? (
                            <Badge
                              variant="outline"
                              className="text-[10px] font-normal border-destructive/30 text-destructive bg-destructive/5"
                            >
                              Restricted
                            </Badge>
                          ) : !editable ? (
                            <Badge
                              variant="outline"
                              className="text-[10px] font-normal border-border text-muted-foreground bg-muted/40"
                            >
                              View Only
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground leading-relaxed line-clamp-2">
                        {card.description}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}

            {(userRole === "super_admin" || userRole === "hr_admin") && (
              <Link
                to="/dashboard/billing"
                className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl transition-all duration-200 hover:-translate-y-1 hover:border-foreground/30 hover:shadow-xl hover:bg-accent/40 text-left cursor-pointer"
              >
                <div className="flex items-start gap-4">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br border from-emerald-500/20 to-indigo-500/20 text-indigo-400 border-indigo-500/30 transition-transform duration-200 group-hover:scale-105">
                    <CreditCard className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-semibold tracking-tight text-foreground transition-colors group-hover:text-primary">
                        Billing & Subscription
                      </h3>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground leading-relaxed line-clamp-2">
                      Manage OFC360 subscription plans, dynamic employee seat pricing, Razorpay checkout, and GST invoices.
                    </p>
                  </div>
                </div>
              </Link>
            )}
          </div>


        </div>
      ) : (
        /* ── 2. ACTIVE SECTION VIEW ──────────────────────────────────── */
        <div className="space-y-6">
          {/* Active Section Content */}
          {!isAccessible ? (
            <AccessDeniedView
              title={`${currentCardMeta?.label} Settings Restricted`}
              message={`Your role (${getRbacRoleLabel(userRole)}) does not have permission to access ${currentCardMeta?.label} settings. Only authorized administrators may modify this module.`}
              currentRole={getRbacRoleLabel(userRole)}
            />
          ) : (
            <React.Suspense
              fallback={
                <div className="space-y-4 p-6 border rounded-xl bg-card animate-pulse">
                  <div className="h-6 w-48 bg-muted rounded" />
                  <div className="h-4 w-96 bg-muted/60 rounded" />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
                    <div className="h-24 bg-muted/40 rounded-lg" />
                    <div className="h-24 bg-muted/40 rounded-lg" />
                  </div>
                </div>
              }
            >
              {activeSection === "company" && (
                <CompanySection canEdit={canEdit} onDirtyChange={setIsCurrentFormDirty} />
              )}
              {activeSection === "profile" && (
                <MyProfileSection canEdit={canEdit} onDirtyChange={setIsCurrentFormDirty} />
              )}
              {activeSection === "security" && (
                <SecuritySection canEdit={canEdit} onDirtyChange={setIsCurrentFormDirty} />
              )}
              {activeSection === "employees" && (
                <EmployeesSection canEdit={canEdit} onDirtyChange={setIsCurrentFormDirty} />
              )}
              {activeSection === "attendance" && (
                <AttendanceSection canEdit={canEdit} onDirtyChange={setIsCurrentFormDirty} />
              )}
              {activeSection === "leave" && (
                <LeaveSection canEdit={canEdit} onDirtyChange={setIsCurrentFormDirty} />
              )}
              {activeSection === "payroll" && (
                <PayrollSection canEdit={canEdit} onDirtyChange={setIsCurrentFormDirty} />
              )}
              {activeSection === "documents" && (
                <DocumentsSection canEdit={canEdit} onDirtyChange={setIsCurrentFormDirty} />
              )}
              {activeSection === "assets" && (
                <AssetsSection canEdit={canEdit} onDirtyChange={setIsCurrentFormDirty} />
              )}
              {activeSection === "notifications" && (
                <NotificationsSection canEdit={canEdit} onDirtyChange={setIsCurrentFormDirty} />
              )}
            </React.Suspense>
          )}
        </div>
      )}

      {/* Unsaved Changes Confirmation Dialog */}
      <Dialog open={confirmSwitchOpen} onOpenChange={setConfirmSwitchOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2 text-amber-500">
              <AlertTriangle className="h-5 w-5" />
              <DialogTitle className="text-base font-semibold text-foreground">
                Unsaved Changes
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-muted-foreground pt-2">
              You have unsaved changes in the current section. Leaving now will discard your
              modifications. Do you want to proceed?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0 pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setConfirmSwitchOpen(false);
                setPendingSectionSwitch(null);
              }}
            >
              Stay on Page
            </Button>
            <Button type="button" variant="destructive" size="sm" onClick={handleConfirmSwitch}>
              Discard & Switch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
