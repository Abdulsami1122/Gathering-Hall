"use client";

import React from "react";
import Link from "next/link";
import { ShieldAlert, ArrowRight } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import {
  StaffPermission,
  getFirstAllowedDashboardRoute,
  userHasPermission,
} from "@/lib/permissions";

interface PermissionGuardProps {
  required: StaffPermission | StaffPermission[];
  children: React.ReactNode;
  title?: string;
}

export function PermissionGuard({ required, children, title }: PermissionGuardProps) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#1e382b] border-t-transparent" />
      </div>
    );
  }

  if (userHasPermission(user, required)) {
    return <>{children}</>;
  }

  const fallbackHref = getFirstAllowedDashboardRoute(user);

  return (
    <div className="mx-auto max-w-lg py-14 px-4">
      <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-7 text-center shadow-2xs space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700 border border-amber-200">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <div>
          <h2 className="font-serif text-2xl text-[#1f2421] font-normal">
            {title || "Access Restricted"}
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-[#7a6f60] leading-relaxed">
            Your staff account does not have permission to view or manage this section. Contact your Hall Owner if you need access.
          </p>
        </div>
        {fallbackHref !== "/login" && (
          <div className="pt-1">
            <Link
              href={fallbackHref}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-4 py-2 text-xs font-semibold text-white transition shadow-xs"
            >
              <span>Go to Available Section</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
