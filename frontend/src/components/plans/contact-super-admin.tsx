"use client";

import { useQuery } from "@tanstack/react-query";
import { MessageCircle, Mail, Phone } from "lucide-react";
import { settingsApi, PublicSupportSettings } from "@/services/api/settings.api";

/** Best way to reach the Super Admin: WhatsApp first, then email, then phone (from Super Admin → Settings). */
export function useSuperAdminContact(ownerName?: string) {
  const { data } = useQuery<PublicSupportSettings | undefined>({
    queryKey: ["public-support-settings"],
    queryFn: async () => ((await settingsApi.getPublicSupport()) as { support: PublicSupportSettings }).support,
    staleTime: 5 * 60_000,
  });

  const message = `Hello, my Gathering Hall free trial has expired${ownerName ? ` (${ownerName})` : ""}. Please activate my subscription.`;
  let digits = (data?.supportWhatsApp || "").replace(/[^0-9]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = `92${digits.slice(1)}`;

  if (digits) return { href: `https://wa.me/${digits}?text=${encodeURIComponent(message)}`, kind: "whatsapp" as const, external: true };
  if (data?.supportEmail)
    return { href: `mailto:${data.supportEmail}?subject=${encodeURIComponent("Subscription activation")}&body=${encodeURIComponent(message)}`, kind: "email" as const, external: false };
  if (data?.supportPhone) return { href: `tel:${data.supportPhone.replace(/\s/g, "")}`, kind: "phone" as const, external: false };
  return { href: null, kind: "none" as const, external: false };
}

export function ContactSuperAdminButton({ ownerName, className = "" }: { ownerName?: string; className?: string }) {
  const c = useSuperAdminContact(ownerName);
  const Icon = c.kind === "email" ? Mail : c.kind === "phone" ? Phone : MessageCircle;
  const base =
    "inline-flex items-center justify-center gap-2 rounded-xl bg-[#1e382b] hover:bg-[#162a20] px-5 py-3 text-sm font-semibold text-white transition active:scale-[0.99]";
  if (!c.href) {
    return (
      <span className={`${base} opacity-60 cursor-not-allowed ${className}`} title="Contact details are not set yet">
        <Icon className="h-4 w-4" />
        Contact Super Admin
      </span>
    );
  }
  return (
    <a
      href={c.href}
      target={c.external ? "_blank" : undefined}
      rel={c.external ? "noopener noreferrer" : undefined}
      className={`${base} ${className}`}
    >
      <Icon className="h-4 w-4" />
      Contact Super Admin
    </a>
  );
}
