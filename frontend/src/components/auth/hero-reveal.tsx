"use client";

import React from "react";

/**
 * Staged hero headline used on the sign-in / sign-up panel:
 *   1. the first word rises in letter by letter,
 *   2. the italic accent word sweeps in with a gold underline,
 *   3. the supporting text fades up.
 * Timings are in seconds. All motion is disabled for users who prefer reduced motion (see globals.css).
 */
export function RevealLetters({
  text,
  start = 0,
  stagger = 0.055,
  className = "",
}: {
  text: string;
  start?: number;
  stagger?: number;
  className?: string;
}) {
  return (
    <span className={className} aria-label={text} role="text">
      {Array.from(text).map((ch, i) => (
        <span
          key={`${ch}-${i}`}
          aria-hidden="true"
          className="hero-letter"
          style={{ animationDelay: `${start + i * stagger}s` }}
        >
          {ch === " " ? " " : ch}
        </span>
      ))}
    </span>
  );
}

export function RevealAccent({
  children,
  delay = 0,
  className = "",
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <span
      className={`hero-accent ${className}`}
      style={{ ["--hero-delay" as string]: `${delay}s` } as React.CSSProperties}
    >
      {children}
    </span>
  );
}

export function RevealText({
  children,
  delay = 0,
  className = "",
  as: Tag = "p",
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
  as?: "p" | "div" | "span";
}) {
  return (
    <Tag className={`hero-text ${className}`} style={{ animationDelay: `${delay}s` }}>
      {children}
    </Tag>
  );
}
