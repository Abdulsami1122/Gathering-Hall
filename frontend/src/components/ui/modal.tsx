"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useScrollLock } from "@/hooks/use-scroll-lock";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: React.ReactNode;
  className?: string;
  maxWidth?: string;
  zIndex?: string;
}

export function Modal({
  isOpen,
  onClose,
  children,
  title,
  className = "",
  maxWidth = "max-w-xl",
  zIndex = "z-50",
}: ModalProps) {
  const [mounted, setMounted] = useState(false);
  useScrollLock(isOpen);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      className={`fixed inset-0 ${zIndex} flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 sm:p-6 overflow-y-auto print:static print:block print:bg-transparent print:backdrop-blur-none print:p-0 print:overflow-visible`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        ref={cardRef}
        className={`w-full ${maxWidth} max-h-[92vh] overflow-y-auto rounded-2xl bg-[#faf7f2] p-4 sm:p-6 border border-[#e5ded4] shadow-2xl my-auto animate-fadeIn print:max-w-none print:max-h-none print:overflow-visible print:rounded-none print:bg-white print:p-0 print:border-0 print:shadow-none print:m-0 print:animate-none ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3 mb-4 print:hidden">
            <h3 className="font-extrabold text-[#1f2421] text-lg">{title}</h3>
            <button
              onClick={onClose}
              className="text-[#7a7368] hover:text-[#1f2421] rounded-lg p-1 transition cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body
  );
}
