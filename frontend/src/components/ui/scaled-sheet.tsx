"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Shows a fixed-width sheet of paper (A4 by default) scaled down to fit narrow screens, so the
 * on-screen preview looks exactly like the printout instead of being squeezed into a phone.
 * When printing, the global print stylesheet resets width/height/transform so it prints at full size.
 */
export function ScaledSheet({
  children,
  width = 794, // A4 at 96dpi (210mm)
  className = "",
}: {
  children: React.ReactNode;
  width?: number;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [innerHeight, setInnerHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    const wrap = wrapRef.current;
    const inner = innerRef.current;
    if (!wrap || !inner) return;
    const update = () => {
      setScale(Math.min(1, wrap.clientWidth / width));
      setInnerHeight(inner.offsetHeight);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(wrap);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [width]);

  return (
    <div
      ref={wrapRef}
      className={`scaled-sheet-wrap w-full ${className}`}
      style={{ height: innerHeight !== undefined ? innerHeight * scale : undefined }}
    >
      <div
        ref={innerRef}
        className="scaled-sheet-inner"
        style={{
          width,
          transform: scale < 1 ? `scale(${scale})` : undefined,
          transformOrigin: "top left",
        }}
      >
        {children}
      </div>
    </div>
  );
}
