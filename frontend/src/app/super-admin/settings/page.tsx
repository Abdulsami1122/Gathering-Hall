"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { settingsApi } from "@/services/api/settings.api";
import {
  ShieldCheck,
  Server,
  Database,
  Lock,
  Phone,
  Mail,
  Clock,
  CheckCircle2,
  AlertCircle,
  Save,
  MessageSquare,
  Globe,
} from "lucide-react";

export default function SuperAdminSystemSettingsPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"platform" | "security" | "infrastructure">("platform");
  const [platformName, setPlatformName] = useState("Chamkani Gathering Hall Management");
  const [supportPhone, setSupportPhone] = useState("+92 300 1234567");
  const [supportEmail, setSupportEmail] = useState("support@chamkani-halls.com");
  const [supportWhatsApp, setSupportWhatsApp] = useState("+92 300 1234567");
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [instantHallApproval, setInstantHallApproval] = useState(true);
  const [minPasswordLength, setMinPasswordLength] = useState(6);
  const [sessionTimeoutDays, setSessionTimeoutDays] = useState(30);
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data: systemData } = useQuery({
    queryKey: ["super-admin-system-settings"],
    queryFn: () => settingsApi.getSystemSettings(),
  });

  // Load saved system settings from backend (and fall back to localStorage)
  useEffect(() => {
    if (systemData?.settings) {
      const s = systemData.settings;
      if (s.platformName) setPlatformName(s.platformName);
      setSupportPhone(s.supportPhone ?? "");
      setSupportEmail(s.supportEmail ?? "");
      setSupportWhatsApp(s.supportWhatsApp ?? "");
      if (typeof s.maintenanceMode === "boolean") setMaintenanceMode(s.maintenanceMode);
      if (typeof s.instantHallApproval === "boolean") setInstantHallApproval(s.instantHallApproval);
      if (s.minPasswordLength) setMinPasswordLength(s.minPasswordLength);
      if (s.sessionTimeoutDays) setSessionTimeoutDays(s.sessionTimeoutDays);
      try {
        localStorage.setItem("gathering_hall_system_settings", JSON.stringify(s));
      } catch {}
      return;
    }

    try {
      const saved = localStorage.getItem("gathering_hall_system_settings");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.platformName) setPlatformName(parsed.platformName);
        if (typeof parsed.supportPhone === "string") setSupportPhone(parsed.supportPhone);
        if (typeof parsed.supportEmail === "string") setSupportEmail(parsed.supportEmail);
        if (typeof parsed.supportWhatsApp === "string") setSupportWhatsApp(parsed.supportWhatsApp);
        if (typeof parsed.maintenanceMode === "boolean") setMaintenanceMode(parsed.maintenanceMode);
        if (typeof parsed.instantHallApproval === "boolean") setInstantHallApproval(parsed.instantHallApproval);
        if (parsed.minPasswordLength) setMinPasswordLength(parsed.minPasswordLength);
        if (parsed.sessionTimeoutDays) setSessionTimeoutDays(parsed.sessionTimeoutDays);
      }
    } catch {}
  }, [systemData]);

  const saveMutation = useMutation({
    mutationFn: (payload: {
      platformName: string;
      supportPhone: string;
      supportEmail: string;
      supportWhatsApp: string;
      maintenanceMode: boolean;
      instantHallApproval: boolean;
      minPasswordLength: number;
      sessionTimeoutDays: number;
    }) => settingsApi.updateSystemSettings(payload),
    onSuccess: (res, variables) => {
      const merged = res?.settings || { ...variables, updatedAt: new Date().toISOString() };
      try {
        localStorage.setItem("gathering_hall_system_settings", JSON.stringify(merged));
      } catch {}
      queryClient.invalidateQueries({ queryKey: ["super-admin-system-settings"] });
      queryClient.invalidateQueries({ queryKey: ["public-support-settings"] });
      setStatusMsg({
        type: "success",
        text: "System & login support settings saved successfully!",
      });
      setTimeout(() => setStatusMsg(null), 4000);
    },
    onError: (err: unknown) => {
      const rawMsg = err instanceof Error ? err.message : "Failed to save system settings.";
      const msg =
        rawMsg === "Endpoint not found"
          ? "Backend server needs a restart to load the new settings endpoint (stop backend and run: npm run dev:backend)."
          : rawMsg;
      setStatusMsg({ type: "error", text: msg });
    },
  });

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    saveMutation.mutate({
      platformName: platformName.trim(),
      supportPhone: supportPhone.trim(),
      supportEmail: supportEmail.trim(),
      supportWhatsApp: supportWhatsApp.trim(),
      maintenanceMode,
      instantHallApproval,
      minPasswordLength,
      sessionTimeoutDays,
    });
  };

  return (
    <div className="space-y-5 select-none font-sans">
      {/* ============================================================== */}
      {/* 1. TOP EDITORIAL HEADER (Matches Owner Settings)               */}
      {/* ============================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-[#1f2421] font-normal tracking-tight">
            System Settings
          </h1>
          <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
            Configure platform identity, owner support channels, security policies, and infrastructure status
          </p>
        </div>

        {statusMsg && (
          <div
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold shadow-2xs animate-fadeIn ${
              statusMsg.type === "success"
                ? "bg-[#eaf5ef] border border-[#cce5d6] text-[#1e382b]"
                : "bg-rose-50 border border-rose-200 text-rose-700"
            }`}
          >
            {statusMsg.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-[#1e382b] shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* 2. HORIZONTAL PILL TABS (Exact Owner Settings Tab Bar Style)   */}
      {/* ============================================================== */}
      <div className="flex flex-wrap gap-1 rounded-lg border border-[#e5ded4] bg-[#faf7f2] p-1 w-fit shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveTab("platform")}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold transition cursor-pointer ${
            activeTab === "platform"
              ? "bg-[#1e382b] text-white shadow-xs"
              : "text-[#7a6f60] hover:text-[#1f2421] hover:bg-[#ebe3d7]/30"
          }`}
        >
          <Globe className="h-4 w-4" />
          <span>Platform & Support</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("security")}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold transition cursor-pointer ${
            activeTab === "security"
              ? "bg-[#1e382b] text-white shadow-xs"
              : "text-[#7a6f60] hover:text-[#1f2421] hover:bg-[#ebe3d7]/30"
          }`}
        >
          <Lock className="h-4 w-4" />
          <span>Security Policies</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("infrastructure")}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold transition cursor-pointer ${
            activeTab === "infrastructure"
              ? "bg-[#1e382b] text-white shadow-xs"
              : "text-[#7a6f60] hover:text-[#1f2421] hover:bg-[#ebe3d7]/30"
          }`}
        >
          <Server className="h-4 w-4" />
          <span>Infrastructure</span>
        </button>
      </div>

      <form onSubmit={handleSaveSettings} className="space-y-5">
        {/* TAB 1: PLATFORM & SUPPORT */}
        {activeTab === "platform" && (
          <>
            <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-6 sm:p-7 space-y-5 shadow-2xs">
              <div className="pb-4 border-b border-[#e5ded4]">
                <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">
                  Platform Identity & Localization
                </h3>
                <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
                  Core metadata shown across administrative and hall owner portals
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#1f2421]">Platform Brand Name</label>
                  <input
                    type="text"
                    required
                    value={platformName}
                    onChange={(e) => setPlatformName(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1f2421]">Operating Timezone</label>
                  <input
                    type="text"
                    disabled
                    value="Asia/Karachi (PKT, UTC+5)"
                    className="mt-1.5 w-full rounded-lg border border-[#d6cec3] bg-[#ebe3d7]/50 px-3.5 py-2 text-xs text-[#7a6f60] cursor-not-allowed font-medium"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-6 sm:p-7 space-y-5 shadow-2xs">
              <div className="pb-4 border-b border-[#e5ded4]">
                <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">
                  Login Page & Owner Support Channels
                </h3>
                <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
                  Email, Mobile Number, and WhatsApp Number displayed on the Login page footer and support contacts
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#1f2421]">Mobile Number</label>
                  <div className="relative mt-1.5">
                    <Phone className="h-4 w-4 text-[#7a7368] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={supportPhone}
                      onChange={(e) => setSupportPhone(e.target.value)}
                      placeholder="+92 300 1234567"
                      className="w-full rounded-lg border border-[#d6cec3] bg-white pl-9 pr-3.5 py-2 text-xs text-[#1f2421] font-mono focus:border-[#1e382b] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1f2421]">WhatsApp Number</label>
                  <div className="relative mt-1.5">
                    <MessageSquare className="h-4 w-4 text-[#1e382b] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={supportWhatsApp}
                      onChange={(e) => setSupportWhatsApp(e.target.value)}
                      placeholder="+92 300 1234567"
                      className="w-full rounded-lg border border-[#d6cec3] bg-white pl-9 pr-3.5 py-2 text-xs text-[#1f2421] font-mono focus:border-[#1e382b] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1f2421]">Support Email</label>
                  <div className="relative mt-1.5">
                    <Mail className="h-4 w-4 text-[#7a7368] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={supportEmail}
                      onChange={(e) => setSupportEmail(e.target.value)}
                      placeholder="support@chamkani-halls.com"
                      className="w-full rounded-lg border border-[#d6cec3] bg-white pl-9 pr-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: SECURITY & POLICIES */}
        {activeTab === "security" && (
          <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-6 sm:p-7 space-y-5 shadow-2xs">
            <div className="pb-4 border-b border-[#e5ded4]">
              <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">
                Security Policies & Access Control
              </h3>
              <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
                Owner onboarding policies, authentication parameters, and maintenance controls
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 rounded-xl border border-[#e5ded4] bg-white">
                <div className="pr-4">
                  <p className="text-xs sm:text-sm font-bold text-[#1f2421]">
                    Direct Owner Portal Activation (Auto-Approved)
                  </p>
                  <p className="text-[11px] text-[#7a6f60] mt-0.5">
                    Allow verified hall owners to access their venue portal immediately upon approval.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={instantHallApproval}
                    onChange={(e) => setInstantHallApproval(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[#d6cec3] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#1e382b]" />
                </label>
              </div>

              <div className="flex items-center justify-between p-4 rounded-xl border border-[#e5ded4] bg-white">
                <div className="pr-4">
                  <p className="text-xs sm:text-sm font-bold text-[#1f2421]">
                    Platform Maintenance Mode
                  </p>
                  <p className="text-[11px] text-[#7a6f60] mt-0.5">
                    Temporarily display maintenance notice across non-admin portals during scheduled upgrades.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={maintenanceMode}
                    onChange={(e) => setMaintenanceMode(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[#d6cec3] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#1e382b]" />
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-bold text-[#1f2421]">Minimum Password Length</label>
                  <input
                    type="number"
                    min={6}
                    max={24}
                    value={minPasswordLength}
                    onChange={(e) => setMinPasswordLength(parseInt(e.target.value, 10) || 6)}
                    className="mt-1.5 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                  />
                  <p className="text-[11px] text-[#7a6f60] mt-1">
                    Applies to newly created owner passwords and resets.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1f2421]">Owner Session Timeout (Days)</label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={sessionTimeoutDays}
                    onChange={(e) => setSessionTimeoutDays(parseInt(e.target.value, 10) || 30)}
                    className="mt-1.5 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                  />
                  <p className="text-[11px] text-[#7a6f60] mt-1">
                    Duration before refresh tokens require re-authentication.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: INFRASTRUCTURE HEALTH */}
        {activeTab === "infrastructure" && (
          <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-6 sm:p-7 space-y-5 shadow-2xs">
            <div className="pb-4 border-b border-[#e5ded4]">
              <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">
                Operational Infrastructure & Health
              </h3>
              <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
                Real-time server daemons, background schedulers, and database status
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl border border-[#e5ded4] bg-white">
                <div className="flex items-center gap-2 text-[10px] font-bold text-[#7a6f60] uppercase tracking-wider">
                  <Database className="h-4 w-4 text-[#1e382b]" />
                  <span>PostgreSQL DB</span>
                </div>
                <p className="font-bold text-sm text-[#1e382b] mt-2 flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Connected (Prisma)
                </p>
                <p className="text-[11px] text-[#7a6f60] mt-1">Chamkani Gathering Hall</p>
              </div>

              <div className="p-4 rounded-xl border border-[#e5ded4] bg-white">
                <div className="flex items-center gap-2 text-[10px] font-bold text-[#7a6f60] uppercase tracking-wider">
                  <Clock className="h-4 w-4 text-[#c28e36]" />
                  <span>Session & Token Guard</span>
                </div>
                <p className="font-bold text-sm text-[#1f2421] mt-2 flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Active Service
                </p>
                <p className="text-[11px] text-[#7a6f60] mt-1">Owner access & token validation</p>
              </div>

              <div className="p-4 rounded-xl border border-[#e5ded4] bg-white">
                <div className="flex items-center gap-2 text-[10px] font-bold text-[#7a6f60] uppercase tracking-wider">
                  <ShieldCheck className="h-4 w-4 text-[#1e382b]" />
                  <span>Security Engine</span>
                </div>
                <p className="font-bold text-sm text-[#1f2421] mt-2 flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> JWT + Bcrypt
                </p>
                <p className="text-[11px] text-[#7a6f60] mt-1">Strict RBAC Enforced</p>
              </div>
            </div>
          </div>
        )}

        {/* Save Button (Always visible on editable tabs) */}
        {activeTab !== "infrastructure" && (
          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white active:scale-95 transition cursor-pointer shadow-xs disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saveMutation.isPending ? "Saving..." : "Save System Settings"}</span>
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
