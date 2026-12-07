"use client";

import { useState, useMemo, useEffect, useId } from "react";

export interface MonthlyChartItem {
  month: string;
  shortMonth?: string;
  yearMonth?: string;
  revenue: number;
  bookings?: number;
  bookingsCount?: number;
  isSelected?: boolean;
}

interface MonthlyLineChartProps {
  data: MonthlyChartItem[];
  heightClass?: string;
}

function formatCompactPKR(amount: number): string {
  if (amount >= 1_000_000) {
    const val = (amount / 1_000_000).toFixed(amount % 1_000_000 === 0 ? 0 : 1);
    return `${val}M`;
  }
  if (amount >= 1_000) {
    const val = (amount / 1_000).toFixed(amount % 1_000 === 0 ? 0 : 1);
    return `${val}k`;
  }
  return amount.toLocaleString();
}

export function MonthlyLineChart({
  data,
  heightClass = "h-36 sm:h-44",
}: MonthlyLineChartProps) {
  const safeData = useMemo(() => {
    if (data && data.length > 0) return data;
    return [
      { month: "Jul", revenue: 0, bookings: 0 },
      { month: "Aug", revenue: 0, bookings: 0 },
      { month: "Sep", revenue: 0, bookings: 0 },
      { month: "Oct", revenue: 0, bookings: 0 },
      { month: "Nov", revenue: 0, bookings: 0 },
      { month: "Dec", revenue: 0, bookings: 0 },
    ];
  }, [data]);

  const selectedIndex = useMemo(() => {
    const idx = safeData.findIndex((d) => d.isSelected);
    if (idx !== -1) return idx;
    // Default focus on latest non-zero month or the last month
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
  const activeRev = Number(activeItem?.revenue || 0);
  const activeBookings = Number(activeItem?.bookings ?? activeItem?.bookingsCount ?? 0);

  const maxRev = useMemo(
    () => Math.max(...safeData.map((d) => Number(d.revenue || 0)), 1),
    [safeData]
  );

  // Coordinate space (0..100) for SVG path + CSS percentage positioning for crisp unstretched nodes
  const padX = 7;
  const minY = 20;
  const maxY = 86;

  const points = useMemo(() => {
    const count = safeData.length;
    return safeData.map((item, idx) => {
      const rev = Number(item.revenue || 0);
      const x = count <= 1 ? 50 : padX + (idx / (count - 1)) * (100 - padX * 2);
      const y = rev > 0 ? maxY - (rev / maxRev) * (maxY - minY) : maxY;
      return { x, y, rev, item, idx };
    });
  }, [safeData, maxRev]);

  // Smooth curly Bezier curve without baseline overshoot
  const { linePath, areaPath } = useMemo(() => {
    if (points.length === 0) return { linePath: "", areaPath: "" };
    if (points.length === 1) {
      const p = points[0];
      return {
        linePath: `M ${p.x} ${p.y}`,
        areaPath: `M ${p.x} ${maxY} L ${p.x} ${p.y} L ${p.x} ${maxY} Z`,
      };
    }

    let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const midX = (p0.x + p1.x) / 2;
      d += ` C ${midX.toFixed(2)} ${p0.y.toFixed(2)}, ${midX.toFixed(2)} ${p1.y.toFixed(
        2
      )}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
    }

    const first = points[0];
    const last = points[points.length - 1];
    const area = `${d} L ${last.x.toFixed(2)} ${maxY} L ${first.x.toFixed(2)} ${maxY} Z`;
    return { linePath: d, areaPath: area };
  }, [points]);

  const hasAnyRevenue = safeData.some((d) => Number(d.revenue || 0) > 0);
  const reactId = useId();
  const gradientId = `incomeLineGrad-${reactId.replace(/:/g, "")}`;

  return (
    <div className="space-y-2">
      {/* Live Digital Readout Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e5ded4] bg-white/80 px-3 py-1.5 text-xs">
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
            <span className="rounded-full bg-[#eaf5ef] border border-[#1e382b]/20 px-2 py-0.5 text-[10px] font-bold text-[#1e382b]">
              Selected
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 font-mono tabular-nums">
          <span className="font-bold text-[#1e382b]">
            PKR {activeRev.toLocaleString()}
          </span>
          <span className="text-[11px] text-[#7a6f60]">
            {activeBookings} {activeBookings === 1 ? "booking" : "bookings"}
          </span>
        </div>
      </div>

      {/* Curved Digital Line Plot */}
      <div className={`relative w-full ${heightClass} select-none`}>
        {/* Horizontal Dashed Digital Gridlines */}
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between py-[12%]">
          <div className="flex items-center border-b border-dashed border-[#d6cec3]/70">
            <span className="font-mono text-[9px] text-[#9b8f7e] pr-1 -mt-3">
              {hasAnyRevenue ? formatCompactPKR(maxRev) : ""}
            </span>
          </div>
          <div className="flex items-center border-b border-dashed border-[#d6cec3]/70">
            <span className="font-mono text-[9px] text-[#9b8f7e] pr-1 -mt-3">
              {hasAnyRevenue ? formatCompactPKR(Math.round(maxRev / 2)) : ""}
            </span>
          </div>
          <div className="border-b border-[#d6cec3]" />
        </div>

        {/* SVG Curly Line & Area Fill */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e382b" stopOpacity="0.24" />
              <stop offset="85%" stopColor="#1e382b" stopOpacity="0.03" />
              <stop offset="100%" stopColor="#1e382b" stopOpacity="0" />
            </linearGradient>
          </defs>

          {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#1e382b"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              className="transition-all duration-500"
            />
          )}
        </svg>

        {/* Crisp HTML Nodes, Guide Line & Digital Value Pills */}
        {points.map((pt) => {
          const isActive = pt.idx === activeIdx;
          const isSelected = Boolean(pt.item.isSelected);
          const showDigitalPill = pt.rev > 0 || isActive || isSelected;

          return (
            <button
              key={pt.idx}
              data-print-keep="true"
              type="button"
              onMouseEnter={() => setHoveredIdx(pt.idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => setHoveredIdx(pt.idx)}
              style={{ left: `${pt.x}%` }}
              className="group absolute inset-y-0 -translate-x-1/2 w-10 sm:w-12 cursor-pointer focus:outline-none"
              aria-label={`${pt.item.month}: PKR ${pt.rev.toLocaleString()}`}
            >
              {/* Active Vertical Dotted Cursor */}
              {isActive && (
                <span
                  style={{ top: `${pt.y}%`, bottom: `${100 - maxY}%` }}
                  className="pointer-events-none absolute left-1/2 -translate-x-1/2 border-l border-dashed border-[#c28e36]/80"
                />
              )}

              {/* Digital Value Label above point */}
              {showDigitalPill && (
                <span
                  style={{ top: `${Math.max(4, pt.y - 16)}%` }}
                  className={`pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums transition-all ${
                    isActive || isSelected
                      ? "bg-[#1e382b] text-white font-bold shadow-2xs scale-105 z-10"
                      : "bg-white/90 text-[#1f2421] border border-[#e5ded4] font-semibold"
                  }`}
                >
                  {formatCompactPKR(pt.rev)}
                </span>
              )}

              {/* Data Dot */}
              <span
                style={{ top: `${pt.y}%` }}
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-200 ${
                  isActive || isSelected
                    ? "h-3.5 w-3.5 bg-[#c28e36] ring-4 ring-[#c28e36]/25 border-2 border-white z-10"
                    : pt.rev > 0
                    ? "h-2.5 w-2.5 bg-[#1e382b] border-2 border-white group-hover:scale-125"
                    : "h-2 w-2 bg-[#c7bdb0] border border-white group-hover:bg-[#1e382b]"
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* X-Axis Month Labels */}
      <div className="relative h-5 w-full">
        {points.map((pt) => {
          const isActive = pt.idx === activeIdx;
          const isSelected = Boolean(pt.item.isSelected);
          return (
            <button
              key={pt.idx}
              type="button"
              onClick={() => setHoveredIdx(pt.idx)}
              style={{ left: `${pt.x}%` }}
              className={`absolute top-0 -translate-x-1/2 whitespace-nowrap text-[10px] sm:text-[11px] font-mono transition cursor-pointer ${
                isSelected || isActive
                  ? "font-bold text-[#1e382b]"
                  : "font-medium text-[#7a6f60] hover:text-[#1f2421]"
              }`}
            >
              {pt.item.month}
            </button>
          );
        })}
      </div>
    </div>
  );
}
