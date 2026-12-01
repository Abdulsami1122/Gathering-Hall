"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function RedirectToSettings() {
  const router = useRouter();

  useEffect(() => {
    // Single hall management is now fully integrated into Settings (Hall Profile)
    router.replace("/dashboard/settings");
  }, [router]);

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#1e382b] border-t-transparent" />
        <p className="text-xs font-semibold text-[#6c726d]">
          Redirecting to Settings (Hall Profile)...
        </p>
      </div>
    </div>
  );
}
