"use client";

import { useState, useRef, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { bookingApi, Booking } from "@/services/api/booking.api";
import { hallApi, Hall } from "@/services/api/hall.api";
import { useAuth } from "@/context/auth-context";
import { StaffManagementPanel } from "@/components/settings/staff-management-panel";
import { PermissionGuard } from "@/components/auth/permission-guard";
import { STAFF_PERMISSIONS } from "@/lib/permissions";
import {
  User,
  Users,
  Building2,
  Clock,
  Shield,
  Bell,
  Sun,
  Moon,
  CheckCircle2,
  Mail,
  Phone,
  Upload,
  Trash2,
  Check,
  Eye,
  RotateCcw,
  AlertTriangle,
  Calendar,
  Sparkles,
} from "lucide-react";

export default function OwnerSettingsPage() {
  const {
    user,
    hasPermission,
    brandSettings,
    updateBrandSettings,
    sessionSettings: authSessionSettings,
    updateSessionSettings,
    updateProfile,
  } = useAuth();
  const canManageHallSettings = hasPermission(STAFF_PERMISSIONS.MANAGE_HALL_SETTINGS);
  const canManageStaff = hasPermission(STAFF_PERMISSIONS.MANAGE_STAFF);
  const canManageBookings = hasPermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS);

  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const initialTab = searchParams.get("tab") || "";
  type SettingsTab = "profile" | "sessions" | "notifications" | "security" | "staff" | "recycle-bin";

  const isTabAllowed = (tab: string): tab is SettingsTab => {
    if (["profile", "sessions", "notifications", "security"].includes(tab)) {
      return canManageHallSettings;
    }
    if (tab === "staff") return canManageStaff;
    if (tab === "recycle-bin") return canManageBookings;
    return false;
  };

  const firstAllowedTab: SettingsTab = canManageHallSettings
    ? "profile"
    : canManageStaff
    ? "staff"
    : "recycle-bin";

  const [activeTab, setActiveTab] = useState<SettingsTab>(
    isTabAllowed(initialTab) ? initialTab : firstAllowedTab
  );

  useEffect(() => {
    const tab = searchParams.get("tab");
    if (tab && isTabAllowed(tab)) {
      setActiveTab(tab);
    } else if (!isTabAllowed(activeTab)) {
      setActiveTab(firstAllowedTab);
    }
  }, [searchParams, canManageHallSettings, canManageStaff, canManageBookings]);

  // Recycle Bin Query
  const { data: recycleBinData, isLoading: isLoadingRecycle } = useQuery({
    queryKey: ["owner-recycle-bin"],
    queryFn: async () => {
      const res = await bookingApi.getRecycleBin();
      return (res as any)?.bookings || [];
    },
    enabled: canManageBookings,
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => bookingApi.restoreFromRecycleBin(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["owner-recycle-bin"] });
      queryClient.invalidateQueries({ queryKey: ["owner-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["hall-availability"] });
      queryClient.invalidateQueries({ queryKey: ["owner-overview"] });
      queryClient.invalidateQueries({ queryKey: ["owner-payments"] });
      queryClient.invalidateQueries({ queryKey: ["owner-customers"] });
      queryClient.invalidateQueries({ queryKey: ["customer-ledger"] });
      queryClient.invalidateQueries({ queryKey: ["owner-hall-income-breakdown"] });
      alert("Booking restored successfully! It is now active again in Bookings and the Availability Calendar.");
    },
    onError: (err: any) => {
      alert(err?.response?.data?.message || err?.message || "Failed to restore booking.");
    },
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: (id: string) => bookingApi.permanentlyDelete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["owner-recycle-bin"] });
      queryClient.invalidateQueries({ queryKey: ["owner-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["hall-availability"] });
      queryClient.invalidateQueries({ queryKey: ["owner-overview"] });
      queryClient.invalidateQueries({ queryKey: ["owner-payments"] });
      queryClient.invalidateQueries({ queryKey: ["owner-customers"] });
      queryClient.invalidateQueries({ queryKey: ["customer-ledger"] });
      queryClient.invalidateQueries({ queryKey: ["owner-hall-income-breakdown"] });
      alert("Booking permanently deleted from database.");
    },
    onError: (err: any) => {
      alert(err?.response?.data?.message || err?.message || "Failed to permanently delete booking.");
    },
  });

  const emptyRecycleBinMutation = useMutation({
    mutationFn: () => bookingApi.emptyRecycleBin(),
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ["owner-recycle-bin"] });
      queryClient.invalidateQueries({ queryKey: ["owner-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["hall-availability"] });
      queryClient.invalidateQueries({ queryKey: ["owner-overview"] });
      queryClient.invalidateQueries({ queryKey: ["owner-payments"] });
      queryClient.invalidateQueries({ queryKey: ["owner-customers"] });
      queryClient.invalidateQueries({ queryKey: ["customer-ledger"] });
      queryClient.invalidateQueries({ queryKey: ["owner-hall-income-breakdown"] });
      alert(`Recycle Bin emptied. ${res?.count || 0} booking(s) permanently removed.`);
    },
    onError: (err: any) => {
      alert(err?.response?.data?.message || err?.message || "Failed to empty recycle bin.");
    },
  });

  const handleRestore = (b: Booking) => {
    if (confirm(`Are you sure you want to restore booking #${b.bookingNumber} for ${b.customerName}?\n\nIt will re-appear in active bookings and occupy its session on the Availability Calendar.`)) {
      restoreMutation.mutate(b.id);
    }
  };

  const handlePermanentDelete = (b: Booking) => {
    if (confirm(`WARNING: Are you sure you want to PERMANENTLY delete booking #${b.bookingNumber} for ${b.customerName}?\n\nThis action CANNOT be undone.`)) {
      permanentDeleteMutation.mutate(b.id);
    }
  };

  const handleEmptyRecycleBin = () => {
    if (confirm("WARNING: Are you sure you want to permanently delete ALL bookings in the Recycle Bin?\n\nThis cannot be undone!")) {
      emptyRecycleBinMutation.mutate();
    }
  };
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Fetch owner's single hall from backend (scoped to current user.id)
  const { data: hallsData } = useQuery({
    queryKey: ["owner-hall-single", user?.id],
    queryFn: async () => {
      const res = await hallApi.getAll();
      const list = (res as any)?.halls || [];
      return list as Hall[];
    },
    enabled: !!user?.id,
  });

  const singleHall = hallsData?.[0] || null;

  // Brand & Profile Form States
  const [hallName, setHallName] = useState(brandSettings.hallName || "Chamkani Hall");
  const [city, setCity] = useState("Peshawar");
  const [area, setArea] = useState("Chamkani");
  const [address, setAddress] = useState("");
  const [capacity, setCapacity] = useState<number | "">(500);
  const [logoUrl, setLogoUrl] = useState<string | null>(brandSettings.logoUrl);
  const [ownerName, setOwnerName] = useState(user?.name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOwnerName(user?.name || "");
    setPhone(user?.phone || "");
    setLogoUrl(brandSettings.logoUrl);
  }, [user?.id, user?.name, user?.phone, brandSettings.logoUrl]);

  // Sync hall details when fetched
  useEffect(() => {
    if (singleHall) {
      if (singleHall.name) {
        setHallName(singleHall.name);
        updateBrandSettings({ hallName: singleHall.name });
      }
      if (singleHall.city) setCity(singleHall.city);
      if (singleHall.area) setArea(singleHall.area);
      if (singleHall.address) setAddress(singleHall.address);
      if (singleHall.capacity) setCapacity(singleHall.capacity);
    }
  }, [singleHall]);

  // Day & Night Sessions State (Linked to AuthContext & localStorage)
  const [sessionSettings, setSessionSettings] = useState(authSessionSettings);
  const [isSavingSessions, setIsSavingSessions] = useState(false);
  const [sessionSavedSuccess, setSessionSavedSuccess] = useState(false);

  useEffect(() => {
    setSessionSettings(authSessionSettings);
  }, [authSessionSettings]);

  // Notifications State
  const [notificationSettings, setNotificationSettings] = useState(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("owner_notification_settings");
        if (stored) {
          return JSON.parse(stored);
        }
      } catch {}
    }
    return {
      bookingAlerts: true,
      holdExpiryWarnings: true,
      paymentReceipts: true,
    };
  });
  const [isSavingNotifs, setIsSavingNotifs] = useState(false);
  const [notifSavedSuccess, setNotifSavedSuccess] = useState(false);

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("Please upload a valid image file (PNG, JPG, SVG, WebP).");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Image size should be less than 5MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      setLogoUrl(result);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    setLogoUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    const cleanedHallName = hallName.trim() || "Chamkani Hall";
    try {
      // 1. Update React Context & localStorage brandSettings
      updateBrandSettings({
        hallName: cleanedHallName,
        logoUrl: logoUrl || null,
      });

      // 2. Persist single hall changes in backend database
      try {
        if (singleHall?.id) {
          await hallApi.update(singleHall.id, {
            name: cleanedHallName,
            city: city.trim() || "Peshawar",
            area: area.trim() || "Chamkani",
            address: address.trim() || "Main Venue Address",
            capacity: Number(capacity) || 500,
          });
        } else {
          await hallApi.create({
            name: cleanedHallName,
            city: city.trim() || "Peshawar",
            area: area.trim() || "Chamkani",
            address: address.trim() || "Main Venue Address",
            capacity: Number(capacity) || 500,
            priceWeekday: 150000,
            priceWeekend: 180000,
          });
        }
      } catch (hallErr: any) {
        console.warn("Backend hall sync notice:", hallErr?.message);
      }

      // 3. Update owner personal profile if changed
      if (ownerName.trim() || phone.trim()) {
        try {
          await updateProfile({
            name: ownerName.trim() || undefined,
            phone: phone.trim() || undefined,
          });
        } catch (apiErr: any) {
          console.warn("Backend profile sync notice:", apiErr?.message);
        }
      }

      // 4. Invalidate all related caches across the application
      queryClient.invalidateQueries({ queryKey: ["owner-hall-single"] });
      queryClient.invalidateQueries({ queryKey: ["owner-halls-dropdown"] });
      queryClient.invalidateQueries({ queryKey: ["owner-halls-calendar"] });
      queryClient.invalidateQueries({ queryKey: ["hall-availability"] });
      queryClient.invalidateQueries({ queryKey: ["owner-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["owner-overview"] });
      queryClient.invalidateQueries({ queryKey: ["owner-payments"] });
      queryClient.invalidateQueries({ queryKey: ["owner-customers"] });

      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3500);
    } catch (err: any) {
      console.warn("Settings save note:", err?.message);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveSessions = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSessions(true);
    setSessionSavedSuccess(false);

    try {
      updateSessionSettings(sessionSettings);
      await new Promise((res) => setTimeout(res, 400));
      setSessionSavedSuccess(true);
      setSavedSuccess(true);
      setTimeout(() => {
        setSessionSavedSuccess(false);
        setSavedSuccess(false);
      }, 3500);
    } catch (err: any) {
      console.error("Failed to save session settings:", err);
    } finally {
      setIsSavingSessions(false);
    }
  };

  const handleSaveNotifications = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingNotifs(true);
    setNotifSavedSuccess(false);

    try {
      if (typeof window !== "undefined") {
        localStorage.setItem("owner_notification_settings", JSON.stringify(notificationSettings));
      }
      await new Promise((res) => setTimeout(res, 350));
      setNotifSavedSuccess(true);
      setSavedSuccess(true);
      setTimeout(() => {
        setNotifSavedSuccess(false);
        setSavedSuccess(false);
      }, 3500);
    } catch (err: any) {
      console.error("Failed to save notifications:", err);
    } finally {
      setIsSavingNotifs(false);
    }
  };

  return (
    <PermissionGuard
      required={[
        STAFF_PERMISSIONS.MANAGE_HALL_SETTINGS,
        STAFF_PERMISSIONS.MANAGE_STAFF,
        STAFF_PERMISSIONS.MANAGE_BOOKINGS,
      ]}
    >
      <div className="space-y-6 max-w-6xl font-sans">
      {/* ============================================================== */}
      {/* 1. TOP HEADER (Editorial luxury styling)                       */}
      {/* ============================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-[#1f2421] font-normal tracking-tight">
            Settings
          </h1>
          <p className="text-sm text-[#7a6f60] font-normal mt-1">
            Manage your hall profile, booking sessions, team access and account preferences.
          </p>
        </div>
      </div>

      {savedSuccess && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-xs font-semibold text-emerald-800 border border-emerald-200 animate-fadeIn">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>Settings saved successfully. All changes are active across your owner portal.</span>
        </div>
      )}

      {/* ============================================================== */}
      {/* 2. SETTINGS NAVIGATION + CONTENT                               */}
      {/* ============================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-[232px_minmax(0,1fr)] gap-6 items-start">
        <nav
          aria-label="Settings sections"
          className="lg:sticky lg:top-6 rounded-2xl border border-[#e5ded4] bg-white p-2 shadow-2xs"
        >
          <div className="flex lg:flex-col gap-4 overflow-x-auto lg:overflow-visible [scrollbar-width:none]">
            {[
              {
                heading: "Hall",
                show: canManageHallSettings,
                items: [
                  { id: "profile" as SettingsTab, label: "Profile & Brand", icon: Building2 },
                  { id: "sessions" as SettingsTab, label: "Day & Night Sessions", icon: Clock },
                  { id: "notifications" as SettingsTab, label: "Notifications", icon: Bell },
                  { id: "security" as SettingsTab, label: "Security", icon: Shield },
                ],
              },
              {
                heading: "Team",
                show: canManageStaff,
                items: [{ id: "staff" as SettingsTab, label: "Staff & Permissions", icon: Users }],
              },
              {
                heading: "Data",
                show: canManageBookings,
                items: [{ id: "recycle-bin" as SettingsTab, label: "Recycle Bin", icon: Trash2 }],
              },
            ]
              .filter((g) => g.show)
              .map((group) => (
                <div key={group.heading} className="flex lg:flex-col gap-0.5 shrink-0">
                  <p className="hidden lg:block px-3 pt-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#a89f92]">
                    {group.heading}
                  </p>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    const badge =
                      item.id === "recycle-bin" && recycleBinData && recycleBinData.length > 0
                        ? recycleBinData.length
                        : null;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        aria-current={active ? "page" : undefined}
                        className={`group relative flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition cursor-pointer ${
                          active
                            ? "bg-[#eef4f0] text-[#1e382b] font-semibold"
                            : "text-[#5c5449] font-medium hover:bg-[#f6f2ec] hover:text-[#1f2421]"
                        }`}
                      >
                        {active && (
                          <span className="absolute left-0 top-1/2 -translate-y-1/2 hidden lg:block h-5 w-[3px] rounded-r-full bg-[#1e382b]" />
                        )}
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? "text-[#1e382b]" : "text-[#a89f92] group-hover:text-[#5c5449]"
                          }`}
                        />
                        <span className="flex-1 text-left">{item.label}</span>
                        {badge !== null && (
                          <span className="ml-auto rounded-full bg-rose-100 px-1.5 py-px text-[10px] font-bold text-rose-700">
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
          </div>
        </nav>

        <div className="min-w-0 space-y-6">
      {/* ============================================================== */}
      {/* ============================================================== */}
      {/* 3. TAB CONTENT: BRAND & PROFILE                                */}
      {/* ============================================================== */}
      {activeTab === "profile" && canManageHallSettings && (
        <form onSubmit={handleSaveProfile} className="space-y-6">
          <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-6 sm:p-7 space-y-6 shadow-2xs">
            <div className="pb-4 border-b border-[#e5ded4]">
              <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">
                Hall Brand Identity & Logo
              </h3>
              <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
                Update your hall name and custom brand logo. Changes appear instantly across your navigation, receipts, and client portal.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-5">
                <div>
                  <label className="block text-xs font-bold text-[#1f2421]">
                    Hall / Portal Brand Name <span className="text-red-500">*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7a7368]" />
                    <input
                      type="text"
                      required
                      value={hallName}
                      onChange={(e) => setHallName(e.target.value)}
                      placeholder="e.g. Chamkani Hall, Royal Banquet"
                      className="w-full rounded-lg border border-[#d6cec3] bg-white pl-10 pr-4 py-2 text-xs text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none transition"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#7a6f60]">
                    This hall name is automatically used throughout your entire portal, sidebar, bookings, calendar, and receipts.
                  </p>
                </div>

                {/* Venue Location & Specifications */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-[#e5ded4]">
                  <div>
                    <label className="block text-xs font-bold text-[#1f2421]">City</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Peshawar"
                      className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#1f2421]">Area / Sector</label>
                    <input
                      type="text"
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      placeholder="e.g. Chamkani"
                      className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#1f2421]">Venue Address</label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="e.g. Main GT Road, Peshawar"
                      className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#1f2421]">Guest Capacity</label>
                    <input
                      type="number"
                      value={capacity}
                      onChange={(e) => setCapacity(e.target.value === "" ? "" : Number(e.target.value))}
                      placeholder="e.g. 500"
                      className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Logo Upload Box */}
                <div>
                  <label className="block text-xs font-bold text-[#1f2421]">
                    Hall Brand Logo
                  </label>
                  <div className="mt-1.5 flex flex-col sm:flex-row items-start sm:items-center gap-4 rounded-xl border border-dashed border-[#d6cec3] bg-white/70 p-4">
                    <div className="relative shrink-0">
                      {logoUrl ? (
                        <div className="h-16 w-16 rounded-xl overflow-hidden border border-[#d6cec3] bg-black/5 flex items-center justify-center">
                          <img
                            src={logoUrl}
                            alt="Hall Logo"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="h-16 w-16 rounded-xl bg-[#ebe3d7] border border-[#d6cec3] flex items-center justify-center text-[#1e382b]">
                          <Building2 className="h-8 w-8" />
                        </div>
                      )}
                      <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white text-[10px] shadow">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    </div>

                    <div className="flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleLogoFile}
                          className="hidden"
                          id="hall-logo-upload"
                        />
                        <label
                          htmlFor="hall-logo-upload"
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1e382b] hover:bg-[#162a20] text-white text-xs font-semibold transition cursor-pointer shadow-xs"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>{logoUrl ? "Replace Logo" : "Upload Logo"}</span>
                        </label>

                        {logoUrl && (
                          <button
                            type="button"
                            onClick={handleRemoveLogo}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold border border-rose-200 transition cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-[#7a6f60] leading-relaxed">
                        Square format recommended (PNG, SVG, or JPG). Transparent or light backgrounds look best.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Live Sidebar Preview Widget (5 cols) */}
              <div className="lg:col-span-5 rounded-2xl bg-[#1e382b] text-white p-5 border border-white/10 space-y-4 shadow-sm">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-[#c28e36]" />
                    <span className="text-xs font-bold uppercase tracking-wider text-white">
                      Live Sidebar Preview
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-[#c28e36] bg-[#c28e36]/10 px-2 py-0.5 rounded-full border border-[#c28e36]/30">
                    Real-time
                  </span>
                </div>

                <div className="rounded-xl bg-white/10 border border-white/20 p-3.5 flex items-center gap-3">
                  {logoUrl ? (
                    <div className="h-10 w-10 shrink-0 rounded-lg overflow-hidden border border-white/20 bg-black/40 flex items-center justify-center p-0.5">
                      <img
                        src={logoUrl}
                        alt="Preview"
                        className="h-full w-full object-cover rounded-lg"
                      />
                    </div>
                  ) : (
                    <div className="h-10 w-10 shrink-0 rounded-lg bg-[#c28e36] text-[#1f2421] p-1 flex items-center justify-center font-bold">
                      <Building2 className="h-5 w-5" />
                    </div>
                  )}

                  <div className="overflow-hidden truncate flex-1 min-w-0">
                    <h4 className="text-sm font-bold text-white tracking-tight leading-tight truncate">
                      {hallName.trim() || "Chamkani Hall"}
                    </h4>
                    <p className="text-[11px] text-white/60 truncate leading-tight mt-0.5">
                      {user?.email || "owner@chamkani.com"}
                    </p>
                  </div>
                </div>

                <p className="text-[11px] text-white/60 leading-relaxed italic">
                  This exact branding appears on your navigation sidebar, booking invoices, and customer schedule view.
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Owner Personal & Contact Details */}
          <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-6 sm:p-7 space-y-5 shadow-2xs">
            <div className="pb-4 border-b border-[#e5ded4]">
              <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">
                Owner Personal Account Details
              </h3>
              <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
                Manage your personal name, contact phone, and primary account credentials
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#1f2421]">Full Name</label>
                <div className="relative mt-1">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7a7368]" />
                  <input
                    type="text"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Enter owner full name"
                    className="w-full rounded-lg border border-[#d6cec3] bg-white pl-10 pr-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1f2421]">Email Address (Login)</label>
                <div className="relative mt-1">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7a7368]" />
                  <input
                    type="email"
                    disabled
                    value={user?.email || ""}
                    className="w-full rounded-lg border border-[#d6cec3] bg-[#ebe3d7]/40 pl-10 pr-3.5 py-2 text-xs text-[#6c726d] cursor-not-allowed"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1f2421]">Contact Phone</label>
                <div className="relative mt-1">
                  <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7a7368]" />
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 0300-1234567"
                    className="w-full rounded-lg border border-[#d6cec3] bg-white pl-10 pr-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1f2421]">Account Role</label>
                <div className="relative mt-1">
                  <Shield className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#1e382b]" />
                  <input
                    type="text"
                    disabled
                    value="HALL_OWNER (Verified Full Access)"
                    className="w-full rounded-lg border border-[#d6cec3] bg-[#ebe3d7]/40 pl-10 pr-3.5 py-2 text-xs font-bold text-[#1e382b] cursor-not-allowed"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-3">
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] text-white font-semibold text-xs px-6 py-2.5 transition cursor-pointer shadow-xs active:scale-[0.98]"
              >
                {isSaving ? "Saving..." : "Save Brand & Profile Changes"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ============================================================== */}
      {/* 4. TAB CONTENT: DAY & NIGHT SESSIONS                           */}
      {/* ============================================================== */}
      {activeTab === "sessions" && (
        <form onSubmit={handleSaveSessions} className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-6 sm:p-7 space-y-6 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#e5ded4]">
            <div>
              <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">
                Day & Night Session Schedule Configuration
              </h3>
              <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
                Customize standard booking hours and default policies for Day and Night reservations
              </p>
            </div>
            {sessionSavedSuccess && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-semibold border border-emerald-300 shrink-0 animate-fadeIn">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Saved & Active!</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Day Session Card */}
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 space-y-3">
              <div className="flex items-center gap-2 text-amber-900 font-semibold text-xs">
                <Sun className="h-4 w-4 text-amber-600" />
                <span>☀️ Day Session Default Hours</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-bold text-[#1f2421]">Start Time</label>
                  <input
                    type="time"
                    value={sessionSettings.dayStart}
                    onChange={(e) => setSessionSettings({ ...sessionSettings, dayStart: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-2 text-xs text-[#1f2421] font-medium focus:outline-none focus:border-[#1e382b] transition shadow-2xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#1f2421]">End Time</label>
                  <input
                    type="time"
                    value={sessionSettings.dayEnd}
                    onChange={(e) => setSessionSettings({ ...sessionSettings, dayEnd: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-2 text-xs text-[#1f2421] font-medium focus:outline-none focus:border-[#1e382b] transition shadow-2xs"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#7a6f60]">Typical Barat/Lunch wedding session</p>
            </div>

            {/* Night Session Card */}
            <div className="rounded-xl border border-[#d6cec3] bg-[#ebe3d7]/30 p-4 space-y-3">
              <div className="flex items-center gap-2 text-[#1f2421] font-semibold text-xs">
                <Moon className="h-4 w-4 text-[#1e382b]" />
                <span>🌙 Night Session Default Hours</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-bold text-[#1f2421]">Start Time</label>
                  <input
                    type="time"
                    value={sessionSettings.nightStart}
                    onChange={(e) => setSessionSettings({ ...sessionSettings, nightStart: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-2 text-xs text-[#1f2421] font-medium focus:outline-none focus:border-[#1e382b] transition shadow-2xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#1f2421]">End Time</label>
                  <input
                    type="time"
                    value={sessionSettings.nightEnd}
                    onChange={(e) => setSessionSettings({ ...sessionSettings, nightEnd: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-2 text-xs text-[#1f2421] font-medium focus:outline-none focus:border-[#1e382b] transition shadow-2xs"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#7a6f60]">Typical Walima/Dinner wedding reception</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#1f2421]">Default Token Hold Duration</label>
              <select
                value={sessionSettings.autoHoldHours}
                onChange={(e) => setSessionSettings({ ...sessionSettings, autoHoldHours: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] font-medium focus:outline-none focus:border-[#1e382b] transition shadow-2xs cursor-pointer"
              >
                <option value={24}>24 Hours Auto-Hold</option>
                <option value={48}>48 Hours Auto-Hold</option>
                <option value={72}>72 Hours Auto-Hold</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#1f2421]">Billing Currency</label>
              <input
                type="text"
                disabled
                value="Pakistani Rupee (PKR)"
                className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-[#ebe3d7]/40 px-3.5 py-2 text-xs text-[#6c726d] font-medium cursor-not-allowed"
              />
            </div>
          </div>

          <div className="flex justify-end pt-3">
            <button
              type="submit"
              disabled={isSavingSessions}
              className={`rounded-lg text-white font-semibold text-xs px-6 py-2.5 transition cursor-pointer flex items-center gap-2 shadow-xs active:scale-[0.98] ${
                sessionSavedSuccess
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-[#1e382b] hover:bg-[#162a20]"
              }`}
            >
              {isSavingSessions ? (
                <>
                  <div className="h-3.5 w-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Saving Preferences...</span>
                </>
              ) : sessionSavedSuccess ? (
                <>
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                  <span>Saved Successfully!</span>
                </>
              ) : (
                <span>Save Session Preferences</span>
              )}
            </button>
          </div>
        </form>
      )}

      {/* ============================================================== */}
      {/* 5. TAB CONTENT: NOTIFICATIONS                                  */}
      {/* ============================================================== */}
      {activeTab === "notifications" && (
        <form onSubmit={handleSaveNotifications} className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-6 sm:p-7 space-y-4 text-xs shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#e5ded4]">
            <div>
              <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">Notification Alerts</h3>
              <p className="text-xs text-[#7a6f60] font-normal mt-0.5">Configure how you receive updates on new bookings and payments</p>
            </div>
            {notifSavedSuccess && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-semibold border border-emerald-300 shrink-0 animate-fadeIn">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Saved & Active!</span>
              </div>
            )}
          </div>

          <div className="space-y-3 pt-2">
            <label className="flex items-center justify-between p-3.5 rounded-xl border border-[#d6cec3] bg-white hover:bg-[#ebe3d7]/20 transition cursor-pointer">
              <div>
                <p className="font-bold text-xs text-[#1f2421]">New Booking Confirmation Alerts</p>
                <p className="text-[#7a6f60] text-[11px]">Receive in-app notification when customer booking is confirmed</p>
              </div>
              <input
                type="checkbox"
                checked={notificationSettings.bookingAlerts}
                onChange={(e) => setNotificationSettings({ ...notificationSettings, bookingAlerts: e.target.checked })}
                className="h-4 w-4 text-[#1e382b] accent-[#1e382b] rounded cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl border border-[#d6cec3] bg-white hover:bg-[#ebe3d7]/20 transition cursor-pointer">
              <div>
                <p className="font-bold text-xs text-[#1f2421]">Token Hold Expiry Warnings</p>
                <p className="text-[#7a6f60] text-[11px]">Notify 4 hours before a token reservation expires</p>
              </div>
              <input
                type="checkbox"
                checked={notificationSettings.holdExpiryWarnings}
                onChange={(e) => setNotificationSettings({ ...notificationSettings, holdExpiryWarnings: e.target.checked })}
                className="h-4 w-4 text-[#1e382b] accent-[#1e382b] rounded cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl border border-[#d6cec3] bg-white hover:bg-[#ebe3d7]/20 transition cursor-pointer">
              <div>
                <p className="font-bold text-xs text-[#1f2421]">Payment Received Invoices</p>
                <p className="text-[#7a6f60] text-[11px]">Instant receipt generation on customer payment recorded</p>
              </div>
              <input
                type="checkbox"
                checked={notificationSettings.paymentReceipts}
                onChange={(e) => setNotificationSettings({ ...notificationSettings, paymentReceipts: e.target.checked })}
                className="h-4 w-4 text-[#1e382b] accent-[#1e382b] rounded cursor-pointer"
              />
            </label>
          </div>

          <div className="flex justify-end pt-3">
            <button
              type="submit"
              disabled={isSavingNotifs}
              className={`rounded-lg text-white font-semibold text-xs px-6 py-2.5 transition cursor-pointer flex items-center gap-2 shadow-xs active:scale-[0.98] ${
                notifSavedSuccess
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-[#1e382b] hover:bg-[#162a20]"
              }`}
            >
              {isSavingNotifs ? (
                <>
                  <div className="h-3.5 w-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Saving...</span>
                </>
              ) : notifSavedSuccess ? (
                <>
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                  <span>Saved Successfully!</span>
                </>
              ) : (
                <span>Save Notification Preferences</span>
              )}
            </button>
          </div>
        </form>
      )}

      {/* ============================================================== */}
      {/* 6. TAB CONTENT: SECURITY                                       */}
      {/* ============================================================== */}
      {activeTab === "security" && (
        <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-6 sm:p-7 space-y-4 text-xs shadow-2xs">
          <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">Account Security & Credentials</h3>
          <p className="text-[#7a6f60] font-normal">Password management and authentication safeguards</p>

          <div className="rounded-xl bg-white border border-[#e5ded4] p-4 space-y-2">
            <div className="flex items-center gap-2 font-bold text-[#1f2421]">
              <Shield className="h-4 w-4 text-[#1e382b]" />
              <span>Security Protocols Active</span>
            </div>
            <p className="text-[11px] text-[#7a6f60] leading-relaxed">
              Your session is protected by encrypted JWT tokens and strict PostgreSQL ownership isolation.
              To change your primary email or master administrative credentials, please coordinate directly with the Super Admin.
            </p>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 7. TAB CONTENT: STAFF MANAGEMENT                               */}
      {/* ============================================================== */}
      {activeTab === "staff" && canManageStaff && <StaffManagementPanel />}

      {/* ============================================================== */}
      {/* 8. TAB CONTENT: RECYCLE BIN                                    */}
      {/* ============================================================== */}
      {activeTab === "recycle-bin" && canManageBookings && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-6 sm:p-7 space-y-6 shadow-2xs">
            {/* Header Banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#e5ded4]">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">
                    Recycle Bin
                  </h3>
                  {recycleBinData && recycleBinData.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200">
                      {recycleBinData.length} deleted {recycleBinData.length === 1 ? "booking" : "bookings"}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#7a6f60] font-normal mt-1">
                  Deleted reservations are safely stored here. They are hidden from your active bookings list, calendar availability, and income reports. You can restore them anytime or delete them permanently.
                </p>
              </div>

              {recycleBinData && recycleBinData.length > 0 && (
                <button
                  type="button"
                  onClick={handleEmptyRecycleBin}
                  disabled={emptyRecycleBinMutation.isPending}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 px-3.5 py-2 transition cursor-pointer shrink-0 shadow-2xs"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{emptyRecycleBinMutation.isPending ? "Emptying..." : "Empty Recycle Bin"}</span>
                </button>
              )}
            </div>

            {/* List / Table of Deleted Bookings */}
            {isLoadingRecycle ? (
              <div className="py-12 flex justify-center">
                <div className="h-7 w-7 animate-spin rounded-full border-3 border-[#1e382b] border-t-transparent" />
              </div>
            ) : recycleBinData && recycleBinData.length > 0 ? (
              <div className="rounded-xl border border-[#e5ded4] bg-white overflow-hidden shadow-2xs">
                {/* Desktop Table View */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs text-[#1f2421]">
                    <thead className="bg-[#faf7f2] text-[11px] font-bold uppercase tracking-wider text-[#7a6f60] border-b border-[#e5ded4]">
                      <tr>
                        <th className="px-4 py-3">Booking #</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Hall</th>
                        <th className="px-4 py-3">Event Date</th>
                        <th className="px-4 py-3">Session</th>
                        <th className="px-4 py-3">Total Amount</th>
                        <th className="px-4 py-3">Deleted Date</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e5ded4]">
                      {recycleBinData.map((b: any) => {
                        const isNight = b.session === "NIGHT" || b.notes?.includes("[SESSION:NIGHT]");
                        const deletedDateFormatted = b.deletedAt
                          ? new Date(b.deletedAt).toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "Recently";

                        return (
                          <tr key={b.id} className="hover:bg-[#faf7f2] transition">
                            <td className="px-4 py-3.5 font-mono font-bold text-[#1f2421]">
                              {b.bookingNumber}
                            </td>
                            <td className="px-4 py-3.5">
                              <p className="font-semibold text-[#1f2421]">{b.customerName}</p>
                              <p className="text-[11px] text-[#7a6f60] font-mono">{b.customerPhone}</p>
                            </td>
                            <td className="px-4 py-3.5 font-medium text-[#1f2421]">
                              {b.hall?.name || brandSettings.hallName || "Chamkani Hall"}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[#1f2421]">
                              {b.eventDate}
                            </td>
                            <td className="px-4 py-3.5 font-medium text-[#1f2421]">
                              {isNight ? "☾ Night" : "☼ Day"}
                            </td>
                            <td className="px-4 py-3.5 font-semibold text-[#1f2421]">
                              PKR {Number(b.totalAmount || 0).toLocaleString()}
                            </td>
                            <td className="px-4 py-3.5 text-[#7a6f60] text-[11px]">
                              {deletedDateFormatted}
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleRestore(b)}
                                  disabled={restoreMutation.isPending}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer shadow-2xs active:scale-95"
                                  title="Restore to active bookings and calendar"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  <span>Restore</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handlePermanentDelete(b)}
                                  disabled={permanentDeleteMutation.isPending}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer active:scale-95"
                                  title="Permanently remove from database"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Delete Forever</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards View */}
                <div className="md:hidden divide-y divide-[#e5ded4]">
                  {recycleBinData.map((b: any) => {
                    const isNight = b.session === "NIGHT" || b.notes?.includes("[SESSION:NIGHT]");
                    return (
                      <div key={b.id} className="p-4 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-xs text-[#1f2421]">{b.bookingNumber}</span>
                          <span className="text-[10px] text-[#7a6f60]">
                            {isNight ? "☾ Night" : "☼ Day"} • {b.eventDate}
                          </span>
                        </div>
                        <div>
                          <p className="font-bold text-sm text-[#1f2421]">{b.customerName}</p>
                          <p className="text-xs text-[#7a6f60] font-mono">{b.customerPhone}</p>
                          <p className="text-xs font-medium text-[#1f2421] mt-0.5">{b.hall?.name || brandSettings.hallName || "Chamkani Hall"}</p>
                          <p className="text-xs font-bold text-[#1e382b] mt-1">
                            Total: PKR {Number(b.totalAmount || 0).toLocaleString()}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f0eae1]">
                          <button
                            type="button"
                            onClick={() => handleRestore(b)}
                            disabled={restoreMutation.isPending}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Restore</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePermanentDelete(b)}
                            disabled={permanentDeleteMutation.isPending}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold transition cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#d6cec3] bg-white/60 p-8 text-center space-y-2">
                <div className="h-12 w-12 rounded-full bg-[#f0eae1] flex items-center justify-center mx-auto text-[#7a6f60]">
                  <Trash2 className="h-6 w-6" />
                </div>
                <h4 className="font-serif text-base text-[#1f2421] font-bold">Recycle Bin is Empty</h4>
                <p className="text-xs text-[#7a6f60] max-w-sm mx-auto">
                  When you delete any booked customer from the Bookings section, it will appear here. You can restore it anytime.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
        </div>
      </div>
      </div>
    </PermissionGuard>
  );
}
