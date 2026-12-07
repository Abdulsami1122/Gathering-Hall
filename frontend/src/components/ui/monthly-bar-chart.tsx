"use client";

import { useState, useMemo, useEffect } from "react";

export interface MonthlyChartItem {
  month: string;
  shortMonth?: string;
  yearMonth?: string;
  revenue: number;
  bookings?: number;
  bookingsCount?: number;
  paymentsCount?: number;
  isSelected?: boolean;
}

interface MonthlyBarChartProps {
  data: MonthlyChartItem[];
  heightClass?: string;
}

function formatCompactPKR(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    const val = (abs / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 1);
    return `${sign}${val}M`;
  }
  if (abs >= 1_000) {
    const val = (abs / 1_000).toFixed(abs % 1_000 === 0 ? 0 : 1);
    return `${sign}${val}k`;
  }
  return `${sign}${abs.toLocaleString()}`;
}

export function MonthlyBarChart({
  data,
  heightClass = "h-36 sm:h-40",
}: MonthlyBarChartProps) {
  const safeData = useMemo(() => {
    if (data && data.length > 0) return data.slice(-6);
    return [
      { month: "Jul", revenue: 0, bookings: 0, paymentsCount: 0 },
      { month: "Aug", revenue: 0, bookings: 0, paymentsCount: 0 },
      { month: "Sep", revenue: 0, bookings: 0, paymentsCount: 0 },
      { month: "Oct", revenue: 0, bookings: 0, paymentsCount: 0 },
      { month: "Nov", revenue: 0, bookings: 0, paymentsCount: 0 },
      { month: "Dec", revenue: 0, bookings: 0, paymentsCount: 0 },
    ];
  }, [data]);

  const selectedIndex = useMemo(() => {
    const idx = safeData.findIndex((d) => d.isSelected);
    if (idx !== -1) return idx;
    let topIdx = safeData.length - 1;
    let best = -1;
    safeData.forEach((d, i) => {
      const rev = Number(d.revenue || 0);
      if (rev > best) {
        best = rev;
        topIdx = i;
      }
    });
    return best > 0 ? topIdx : safeData.length - 1;
  }, [safeData]);

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    setHoveredIdx(null);
  }, [data]);

  const activeIdx = hoveredIdx !== null ? hoveredIdx : selectedIndex;
  const activeItem = safeData[activeIdx] || safeData[safeData.length - 1];
  const activeRev = Math.max(0, Number(activeItem?.revenue || 0));
  const activeTransactions = Number(
    activeItem?.paymentsCount ?? activeItem?.bookingsCount ?? activeItem?.bookings ?? 0
  );

  const maxRev = useMemo(
    () => Math.max(...safeData.map((d) => Math.max(0, Number(d.revenue || 0))), 1),
    [safeData]
  );
  const hasAnyRevenue = safeData.some((d) => Number(d.revenue || 0) > 0);

  return (
    <div className="space-y-2.5 select-none">
      {/* Live Readout Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e5ded4] bg-white/85 px-3 py-1.5 text-xs">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              activeItem?.isSelected ? "bg-[#c28e36]" : "bg-[#1e382b]"
            }`}
          />
          <span className="font-mono font-bold text-[#1f2421] uppercase tracking-wide">
            {activeItem?.month || "—"}
          </span>
          {activeItem?.isSelected && (
            <span className="rounded-full bg-[#fef8ed] border border-[#f4dfb6] px-2 py-0.5 text-[10px] font-bold text-[#8a5d12]">
              Selected
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 font-mono tabular-nums">
          <span className="font-bold text-[#1e382b]">
            PKR {activeRev.toLocaleString()}
          </span>
          <span className="text-[11px] text-[#7a6f60]">
            {activeTransactions} {activeTransactions === 1 ? "transaction" : "transactions"}
          </span>
        </div>
      </div>

      {/* Vertical Bar Chart Plot Area */}
      <div className="relative flex gap-2 pt-3">
        {/* Y-Axis Scale Labels (PKR) */}
        <div
          className={`hidden sm:flex flex-col justify-between items-end pr-1.5 pb-6 ${heightClass} text-[9px] font-mono text-[#9b8f7e] shrink-0`}
        >
          <span>{hasAnyRevenue ? `PKR ${formatCompactPKR(maxRev)}` : "PKR 0"}</span>
          <span>{hasAnyRevenue ? `PKR ${formatCompactPKR(Math.round(maxRev / 2))}` : ""}</span>
          <span>PKR 0</span>
        </div>

        {/* Plot Grid & 6 Vertical Bars */}
        <div className="relative flex-1 min-w-0">
          {/* Background Dashed Gridlines */}
          <div className={`pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between`}>
            <div className="border-t border-dashed border-[#d6cec3]/80 w-full" />
            <div className="border-t border-dashed border-[#d6cec3]/60 w-full" />
            <div className="border-t border-[#d6cec3] w-full" />
          </div>

          {/* 6 Month Columns */}
          <div className={`relative z-10 grid grid-cols-6 gap-1.5 sm:gap-3 ${heightClass}`}>
            {safeData.map((item, idx) => {
              const rev = Math.max(0, Number(item.revenue || 0));
              const txCount = Number(item.paymentsCount ?? item.bookingsCount ?? item.bookings ?? 0);
              const isSelected = Boolean(item.isSelected);
              const isHovered = hoveredIdx === idx;
              const isFocused = activeIdx === idx;
              const barPct = rev > 0 ? Math.max(6, Math.round((rev / maxRev) * 100)) : 0;

              // Edge-safe tooltip horizontal alignment
              const tooltipPosClass =
                idx === 0
                  ? "left-0 translate-x-0"
                  : idx === safeData.length - 1
                  ? "right-0 translate-x-0"
                  : "left-1/2 -translate-x-1/2";

              return (
                <button
                  key={`${item.yearMonth || item.month}-${idx}`}
                  data-print-keep="true"
                  type="button"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onFocus={() => setHoveredIdx(idx)}
                  onBlur={() => setHoveredIdx(null)}
                  onClick={() => setHoveredIdx(isHovered ? null : idx)}
                  aria-label={`${item.month}: PKR ${rev.toLocaleString()} across ${txCount} transactions`}
                  className="group relative flex flex-col items-center justify-end h-full focus:outline-none cursor-pointer"
                >
                  {/* Hover / Tap Tooltip */}
                  {isHovered && (
                    <div
                      className={`pointer-events-none absolute -top-2 -translate-y-full z-30 w-max max-w-[175px] rounded-lg border border-[#d6cec3] bg-[#1e382b] text-white px-2.5 py-1.5 text-left shadow-lg ${tooltipPosClass}`}
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#c28e36]">
                        {item.month} {isSelected ? "• Selected" : ""}
                      </p>
                      <p className="text-[11px] font-mono font-bold tabular-nums mt-0.5">
                        PKR {rev.toLocaleString()}
                      </p>
                      <p className="text-[10px] text-white/80">
                        {txCount} {txCount === 1 ? "payment received" : "payments received"}
                      </p>
                    </div>
                  )}

                  {/* Bar Track */}
                  <div className="w-full flex-1 flex flex-col justify-end items-center px-1 sm:px-2 pb-1.5">
                    {/* Compact PKR Label above bar when non-zero or focused */}
                    {(rev > 0 || isFocused) && (
                      <span
                        className={`mb-1 font-mono text-[9px] sm:text-[10px] tabular-nums whitespace-nowrap transition-colors ${
                          isSelected
                            ? "font-bold text-[#8a5d12]"
                            : isFocused
                            ? "font-bold text-[#1e382b]"
                            : "font-medium text-[#7a6f60]"
                        }`}
                      >
                        {rev > 0 ? formatCompactPKR(rev) : "0"}
                      </span>
                    )}

                    {/* Vertical Bar (or zero-height baseline bar) */}
                    {rev > 0 ? (
                      <div
                        style={{ height: `${barPct}%` }}
                        className={`w-full max-w-[34px] rounded-t-md transition-all duration-500 ease-out ${
                          isSelected
                            ? "bg-gradient-to-t from-[#b07d2c] via-[#c28e36] to-[#ddb05b] ring-2 ring-[#c28e36]/35 shadow-sm"
                            : isHovered
                            ? "bg-[#162a20] shadow-sm scale-x-105"
                            : "bg-[#1e382b] group-hover:bg-[#162a20]"
                        }`}
                      />
                    ) : (
                      <div
                        className={`w-full max-w-[34px] h-[3px] rounded-full transition-colors ${
                          isSelected
                            ? "bg-[#c28e36]"
                            : isHovered
                            ? "bg-[#1e382b]"
                            : "bg-[#d6cec3]"
                        }`}
                      />
                    )}
                  </div>

                  {/* Month X-Axis Label */}
                  <div className="h-5 flex items-center justify-center">
                    <span
                      className={`text-[10px] sm:text-[11px] truncate leading-none transition-colors ${
                        isSelected
                          ? "font-bold text-[#8a5d12] underline decoration-[#c28e36] decoration-2 underline-offset-4"
                          : isFocused
                          ? "font-bold text-[#1e382b]"
                          : "font-medium text-[#7a6f60]"
                      }`}
                    >
                      {item.month}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
