"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { settingsApi } from "@/services/api/settings.api";
import { authApi } from "@/services/api/auth.api";
import { useAuth } from "@/context/auth-context";
import { OwnerRecycleBin } from "@/components/super-admin/owner-recycle-bin";
import { OwnerPaymentsPanel } from "@/components/super-admin/owner-payments-panel";
import { PlansManager } from "@/components/super-admin/plans-manager";
import { useSearchParams } from "next/navigation";
import {
  Globe,
  Lock,
  Trash2,
  Wallet,
  Layers,
  Phone,
  Mail,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  Save,
  Eye,
  EyeOff,
  KeyRound,
  Wrench,
  ShieldCheck,
  Send,
} from "lucide-react";

type Section = "support" | "security" | "plans" | "payments" | "recycle";

const inputCls =
  "w-full rounded-lg border border-[#d6cec3] bg-white py-2.5 text-sm text-[#1f2421] placeholder:text-[#a89f92] focus:border-[#1e382b] focus:ring-2 focus:ring-[#1e382b]/10 focus:outline-none transition";

function Banner({ type, text }: { type: "success" | "error"; text: string }) {
  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm font-medium border ${
        type === "success"
          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
          : "bg-rose-50 text-rose-800 border-rose-200"
      }`}
    >
      {type === "success" ? (
        <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-600 shrink-0" />
      ) : (
        <AlertCircle className="h-4 w-4 mt-0.5 text-rose-600 shrink-0" />
      )}
      <span>{text}</span>
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
        checked ? "bg-[#1e382b]" : "bg-[#d6cec3]"
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-[22px]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function Card({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#e5ded4] bg-white shadow-2xs overflow-hidden">
      <div className="px-5 sm:px-6 py-4 border-b border-[#efe9e0] bg-[#fcfaf7]">
        <h3 className="text-base font-semibold text-[#1f2421]">{title}</h3>
        <p className="text-xs sm:text-sm text-[#7a6f60] mt-0.5">{description}</p>
      </div>
      <div className="p-5 sm:p-6 space-y-5">{children}</div>
    </section>
  );
}

export default function SuperAdminSettingsPage() {
  const queryClient = useQueryClient();
  const { logout } = useAuth();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const [section, setSection] = useState<Section>(
    tabParam === "payments" || tabParam === "security" || tabParam === "recycle" || tabParam === "plans" ? tabParam : "support"
  );

  // Platform + support + security policy form
  const [platformName, setPlatformName] = useState("");
  const [supportPhone, setSupportPhone] = useState("");
  const [supportWhatsApp, setSupportWhatsApp] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [minPasswordLength, setMinPasswordLength] = useState(6);
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Change password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data: systemData, isLoading } = useQuery({
    queryKey: ["super-admin-system-settings"],
    queryFn: () => settingsApi.getSystemSettings(),
  });

  useEffect(() => {
    const s = systemData?.settings;
    if (!s) return;
    setPlatformName(s.platformName ?? "");
    setSupportPhone(s.supportPhone ?? "");
    setSupportWhatsApp(s.supportWhatsApp ?? "");
    setSupportEmail(s.supportEmail ?? "");
    setMaintenanceMode(Boolean(s.maintenanceMode));
    setMinPasswordLength(s.minPasswordLength || 6);
  }, [systemData]);

  const saveMutation = useMutation({
    mutationFn: () =>
      settingsApi.updateSystemSettings({
        platformName: platformName.trim(),
        supportPhone: supportPhone.trim(),
        supportWhatsApp: supportWhatsApp.trim(),
        supportEmail: supportEmail.trim(),
        maintenanceMode,
        minPasswordLength,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["super-admin-system-settings"] });
      queryClient.invalidateQueries({ queryKey: ["public-support-settings"] });
      setMsg({ type: "success", text: "Settings saved." });
      setTimeout(() => setMsg(null), 4000);
    },
    onError: (err: unknown) => {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Failed to save settings." });
    },
  });

  const passwordMutation = useMutation({
    mutationFn: () => authApi.changePassword({ currentPassword, newPassword }),
    onSuccess: () => {
      setPwMsg({ type: "success", text: "Password changed. Signing you out…" });
      setTimeout(() => logout(), 1200);
    },
    onError: (err: unknown) => {
      setPwMsg({ type: "error", text: err instanceof Error ? err.message : "Failed to change password." });
    },
  });

  const [mailMsg, setMailMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const testMailMutation = useMutation({
    mutationFn: () => settingsApi.sendTestEmail(),
    onSuccess: (res: any) =>
      setMailMsg({ type: "success", text: `Test email sent to ${res?.to || "your admin address"}. Check the inbox (and Spam).` }),
    onError: (err: unknown) =>
      setMailMsg({ type: "error", text: err instanceof Error ? err.message : "Could not send the test email." }),
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    saveMutation.mutate();
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (newPassword.length < minPasswordLength) {
      setPwMsg({ type: "error", text: `New password must be at least ${minPasswordLength} characters.` });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({ type: "error", text: "New passwords do not match." });
      return;
    }
    passwordMutation.mutate();
  };

  const sections: { id: Section; label: string; icon: React.ElementType }[] = [
    { id: "support", label: "Support", icon: Globe },
    { id: "security", label: "Security", icon: Lock },
    { id: "plans", label: "Plans", icon: Layers },
    { id: "payments", label: "Payments", icon: Wallet },
    { id: "recycle", label: "Recycle Bin", icon: Trash2 },
  ];

  const SaveBar = (
    <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3">
      {msg && <div className="sm:mr-auto sm:flex-1"><Banner type={msg.type} text={msg.text} /></div>}
      <button
        type="submit"
        disabled={saveMutation.isPending || isLoading}
        className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2.5 text-sm font-semibold text-white active:scale-[0.98] transition cursor-pointer disabled:opacity-60"
      >
        <Save className="h-4 w-4" />
        {saveMutation.isPending ? "Saving…" : "Save changes"}
      </button>
    </div>
  );

  return (
    <div className="space-y-5 max-w-6xl font-sans">
      <div>
        <h1 className="font-serif text-2xl sm:text-3xl text-[#1f2421] font-normal tracking-tight">System Settings</h1>
        <p className="text-sm text-[#7a6f60] mt-1">Support contacts, security, owner payments and deleted owners.</p>
      </div>

      {/* Section switcher */}
      <div className="grid grid-cols-3 sm:grid-flow-col gap-1 rounded-xl border border-[#e5ded4] bg-[#faf7f2] p-1 sm:inline-grid sm:w-auto">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSection(s.id)}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 rounded-lg px-2.5 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              section === s.id ? "bg-[#1e382b] text-white shadow-xs" : "text-[#7a6f60] hover:text-[#1f2421]"
            }`}
          >
            <s.icon className="h-4 w-4" />
            {s.label}
          </button>
        ))}
      </div>

      {section === "plans" ? (
        <PlansManager />
      ) : section === "payments" ? (
        <OwnerPaymentsPanel />
      ) : section === "recycle" ? (
        <OwnerRecycleBin />
      ) : isLoading ? (
        <div className="py-16 flex justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#1e382b] border-t-transparent" />
        </div>
      ) : section === "support" ? (
        <form onSubmit={handleSave} className="space-y-5">
          <Card title="Platform" description="The name shown across the owner portals.">
            <div>
              <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Platform name</label>
              <input
                type="text"
                required
                value={platformName}
                onChange={(e) => setPlatformName(e.target.value)}
                className={`${inputCls} px-3.5`}
              />
            </div>
          </Card>

          <Card
            title="Support contacts"
            description="Shown on the login page so owners know how to reach you."
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Mobile number</label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-[#a89f92] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input type="text" value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} placeholder="+92 300 1234567" className={`${inputCls} pl-9 pr-3`} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">WhatsApp number</label>
                <div className="relative">
                  <MessageSquare className="h-4 w-4 text-[#a89f92] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input type="text" value={supportWhatsApp} onChange={(e) => setSupportWhatsApp(e.target.value)} placeholder="+92 300 1234567" className={`${inputCls} pl-9 pr-3`} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Support email</label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-[#a89f92] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input type="email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} placeholder="support@example.com" className={`${inputCls} pl-9 pr-3`} />
                </div>
              </div>
            </div>
          </Card>

          {SaveBar}
        </form>
      ) : (
        <div className="space-y-5">
          {/* Email notifications */}
          <Card
            title="Email notifications"
            description="Sent automatically from your Gmail: welcome + free-trial start, 'trial ends tomorrow', 'trial ended', and a 'new owner signed up' alert to you."
          >
            {mailMsg && <Banner type={mailMsg.type} text={mailMsg.text} />}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#7a6f60]">
                Email settings live in the backend <code className="rounded bg-[#f3eee6] px-1">.env.local</code> file (SMTP_*). Send a test to check they work.
              </p>
              <button
                type="button"
                disabled={testMailMutation.isPending}
                onClick={() => {
                  setMailMsg(null);
                  testMailMutation.mutate();
                }}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-4 py-2.5 text-sm font-semibold text-[#1f2421] cursor-pointer disabled:opacity-60 shrink-0"
              >
                <Send className="h-4 w-4" />
                {testMailMutation.isPending ? "Sending…" : "Send test email"}
              </button>
            </div>
          </Card>

          {/* Change own password */}
          <form onSubmit={handlePasswordSubmit}>
            <Card title="Change your password" description="You'll be signed out on every device after changing it.">
              {pwMsg && <Banner type={pwMsg.type} text={pwMsg.text} />}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  { label: "Current password", value: currentPassword, set: setCurrentPassword, auto: "current-password" },
                  { label: "New password", value: newPassword, set: setNewPassword, auto: "new-password" },
                  { label: "Confirm new password", value: confirmPassword, set: setConfirmPassword, auto: "new-password" },
                ].map((f) => (
                  <div key={f.label}>
                    <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">{f.label}</label>
                    <div className="relative">
                      <KeyRound className="h-4 w-4 text-[#a89f92] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPw ? "text" : "password"}
                        required
                        autoComplete={f.auto}
                        value={f.value}
                        onChange={(e) => f.set(e.target.value)}
                        className={`${inputCls} pl-9 pr-3`}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="inline-flex items-center gap-1.5 self-start text-xs font-semibold text-[#7a6f60] hover:text-[#1f2421] cursor-pointer"
                >
                  {showPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showPw ? "Hide passwords" : "Show passwords"}
                </button>
                <button
                  type="submit"
                  disabled={passwordMutation.isPending}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {passwordMutation.isPending ? "Updating…" : "Update password"}
                </button>
              </div>
            </Card>
          </form>

          {/* Platform security */}
          <form onSubmit={handleSave} className="space-y-5">
            <Card title="Platform security" description="These rules apply to the whole platform immediately.">
              <div className="flex items-start justify-between gap-4 rounded-xl border border-[#e5ded4] bg-[#fcfaf7] p-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-9 w-9 shrink-0 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center">
                    <Wrench className="h-4 w-4 text-amber-700" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#1f2421]">Maintenance mode</p>
                    <p className="text-xs text-[#7a6f60] mt-0.5">
                      Owners and staff can't sign in or use the portal while this is on. Super Admin is not affected.
                    </p>
                  </div>
                </div>
                <Switch checked={maintenanceMode} onChange={setMaintenanceMode} label="Maintenance mode" />
              </div>

              <div className="max-w-xs">
                <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Minimum password length</label>
                <input
                  type="number"
                  min={6}
                  max={24}
                  value={minPasswordLength}
                  onChange={(e) => setMinPasswordLength(Math.min(24, Math.max(6, parseInt(e.target.value, 10) || 6)))}
                  className={`${inputCls} px-3.5`}
                />
                <p className="text-xs text-[#7a6f60] mt-1.5">
                  Enforced on sign-up, new owners and staff, and password resets (6–24).
                </p>
              </div>
            </Card>

            {SaveBar}
          </form>
        </div>
      )}
    </div>
  );
}
