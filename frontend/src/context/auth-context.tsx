"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { authApi, User } from "@/services/api/auth.api";
import { SESSION_EXPIRED_EVENT, clearSession, getAccessToken, saveSession } from "@/lib/session";
import { StaffPermission, userHasPermission } from "@/lib/permissions";

export interface BrandSettings {
  hallName: string;
  logoUrl: string | null;
}

const DEFAULT_BRAND: BrandSettings = {
  hallName: "My Hall",
  logoUrl: null,
};

export interface SessionSettings {
  dayStart: string;
  dayEnd: string;
  nightStart: string;
  nightEnd: string;
  currency: string;
}

export const DEFAULT_SESSION_SETTINGS: SessionSettings = {
  dayStart: "11:00",
  dayEnd: "16:00",
  nightStart: "18:00",
  nightEnd: "00:00",
  currency: "PKR",
};

export function formatTimeLabel(timeStr?: string): string {
  if (!timeStr) return "";
  const cleaned = timeStr.trim();
  if (cleaned.toLowerCase().includes("am") || cleaned.toLowerCase().includes("pm")) {
    return cleaned.replace(/\s+/g, "");
  }
  const parts = cleaned.split(":");
  let hour = parseInt(parts[0], 10);
  const min = parts[1] || "00";
  if (isNaN(hour)) return cleaned;
  const ampm = hour >= 12 && hour < 24 ? "pm" : "am";
  hour = hour % 12;
  if (hour === 0) hour = 12;
  return min === "00" ? `${hour}${ampm}` : `${hour}:${min}${ampm}`;
}

export function getSessionHoursLabel(
  session: "DAY" | "NIGHT",
  settings?: Partial<SessionSettings>
): string {
  if (session === "DAY") {
    const start = formatTimeLabel(settings?.dayStart || "11:00");
    const end = formatTimeLabel(settings?.dayEnd || "16:00");
    return `${start} - ${end}`;
  } else {
    const start = formatTimeLabel(settings?.nightStart || "18:00");
    const end = formatTimeLabel(settings?.nightEnd || "00:00");
    return `${start} - ${end}`;
  }
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (credentials: { email: string; password: string }) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Free trial expired (and no lifetime access): owner and staff can view but not change data. */
  isReadOnly: boolean;
  hasPermission: (required: StaffPermission | StaffPermission[]) => boolean;
  brandSettings: BrandSettings;
  updateBrandSettings: (settings: Partial<BrandSettings>) => void;
  sessionSettings: SessionSettings;
  updateSessionSettings: (settings: Partial<SessionSettings>) => void;
  updateProfile: (data: { name?: string; phone?: string }) => Promise<User>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function getScopedKey(base: string, userId?: string | null) {
  return userId ? `${base}_${userId}` : base;
}

function getEffectiveScopeId(user?: User | null): string | null {
  if (!user) return null;
  if (user.role === "STAFF" && user.ownerId) return user.ownerId;
  return user.id;
}

function readBrandForUser(user?: User | null): BrandSettings {
  let base: BrandSettings = { ...DEFAULT_BRAND };
  const scopeId = getEffectiveScopeId(user);
  if (typeof window !== "undefined" && scopeId) {
    try {
      const stored = localStorage.getItem(getScopedKey("owner_brand_settings", scopeId));
      if (stored) {
        base = { ...base, ...JSON.parse(stored) };
      }
    } catch {}
  }
  // Backend hall name always wins over cached localStorage for the authenticated owner/staff
  if (user?.hallName) {
    base.hallName = user.hallName;
  } else if (user && (user.role === "HALL_OWNER" || user.role === "STAFF") && !user.hallName) {
    base.hallName = DEFAULT_BRAND.hallName;
  }
  return base;
}

function readSessionsForUser(user?: User | null): SessionSettings {
  const scopeId = getEffectiveScopeId(user);
  if (typeof window !== "undefined" && scopeId) {
    try {
      const stored = localStorage.getItem(getScopedKey("owner_session_settings", scopeId));
      if (stored) {
        return { ...DEFAULT_SESSION_SETTINGS, ...JSON.parse(stored) };
      }
    } catch {}
  }
  return DEFAULT_SESSION_SETTINGS;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [brandSettings, setBrandSettings] = useState<BrandSettings>(DEFAULT_BRAND);
  const [sessionSettings, setSessionSettings] = useState<SessionSettings>(DEFAULT_SESSION_SETTINGS);
  const router = useRouter();
  const queryClient = useQueryClient();

  // Remove legacy global unscoped cache keys that previously leaked across accounts
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("owner_brand_settings");
        localStorage.removeItem("owner_session_settings");
      } catch {}
    }
  }, []);

  const syncSettingsForUser = useCallback((targetUser: User | null) => {
    if (!targetUser) {
      setBrandSettings(DEFAULT_BRAND);
      setSessionSettings(DEFAULT_SESSION_SETTINGS);
      return;
    }
    const nextBrand = readBrandForUser(targetUser);
    const nextSessions = readSessionsForUser(targetUser);
    setBrandSettings(nextBrand);
    setSessionSettings(nextSessions);

    const scopeId = getEffectiveScopeId(targetUser);
    if (typeof window !== "undefined" && scopeId) {
      try {
        localStorage.setItem(
          getScopedKey("owner_brand_settings", scopeId),
          JSON.stringify(nextBrand)
        );
      } catch {}
    }
  }, []);

  const updateSessionSettings = useCallback(
    (newSettings: Partial<SessionSettings>) => {
      setSessionSettings((prev) => {
        const updated = { ...prev, ...newSettings };
        const scopeId = getEffectiveScopeId(user);
        if (typeof window !== "undefined" && scopeId) {
          try {
            localStorage.setItem(
              getScopedKey("owner_session_settings", scopeId),
              JSON.stringify(updated)
            );
            window.dispatchEvent(new CustomEvent("owner_session_settings_updated", { detail: updated }));
          } catch {}
        }
        return updated;
      });
    },
    [user]
  );

  useEffect(() => {
    const handleSync = (e: any) => {
      if (e.detail) {
        setSessionSettings((prev) => ({ ...prev, ...e.detail }));
      } else if (user?.id) {
        setSessionSettings(readSessionsForUser(user));
      }
    };
    window.addEventListener("owner_session_settings_updated", handleSync);
    window.addEventListener("storage", handleSync);
    return () => {
      window.removeEventListener("owner_session_settings_updated", handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, [user]);

  const updateBrandSettings = useCallback(
    (newSettings: Partial<BrandSettings>) => {
      setBrandSettings((prev) => {
        const updated = { ...prev, ...newSettings };
        const scopeId = getEffectiveScopeId(user);
        if (typeof window !== "undefined" && scopeId) {
          try {
            localStorage.setItem(
              getScopedKey("owner_brand_settings", scopeId),
              JSON.stringify(updated)
            );
          } catch {}
        }
        return updated;
      });
    },
    [user]
  );

  const updateProfile = useCallback(async (data: { name?: string; phone?: string }) => {
    const res = await authApi.updateProfile(data);
    const updatedUser = (res as any).user as User;
    setUser(updatedUser);
    return updatedUser;
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await authApi.me();
      if (res && (res as any).user) {
        const meUser = (res as any).user as User;
        setUser(meUser);
        syncSettingsForUser(meUser);
      } else {
        setUser(null);
        syncSettingsForUser(null);
      }
    } catch {
      setUser(null);
      syncSettingsForUser(null);
    } finally {
      setIsLoading(false);
    }
  }, [syncSettingsForUser]);

  useEffect(() => {
    // Sessions started before the gh_session marker existed still have their token stored
    const token = getAccessToken();
    if (token) saveSession(token);
    refreshUser();
  }, [refreshUser]);

  // The refresh token no longer works: go to the sign-in page instead of showing errors
  useEffect(() => {
    const onExpired = () => {
      queryClient.clear();
      syncSettingsForUser(null);
      setUser(null);
      const path = window.location.pathname;
      if (path.startsWith("/dashboard") || path.startsWith("/super-admin")) {
        router.replace("/login");
      }
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [queryClient, router, syncSettingsForUser]);

  const login = async (credentials: { email: string; password: string }) => {
    // Wipe previous user's React Query cache before switching accounts
    queryClient.clear();

    const res = await authApi.login(credentials);
    const loggedUser = (res as any).user as User;
    const { token, refreshToken } = res as { token?: string; refreshToken?: string };

    if (token) saveSession(token, refreshToken);

    syncSettingsForUser(loggedUser);
    setUser(loggedUser);
    return loggedUser;
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Continue cleanup on failure
    }
    clearSession();
    if (typeof window !== "undefined") {
      localStorage.removeItem("owner_brand_settings");
      localStorage.removeItem("owner_session_settings");
    }
    queryClient.clear();
    syncSettingsForUser(null);
    setUser(null);
    router.push("/login");
  };

  const hasPermission = useCallback(
    (required: StaffPermission | StaffPermission[]) => userHasPermission(user, required),
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        logout,
        refreshUser,
        isReadOnly: Boolean(user && user.role !== "SUPER_ADMIN" && user.accessRestricted),
        hasPermission,
        brandSettings,
        updateBrandSettings,
        sessionSettings,
        updateSessionSettings,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
