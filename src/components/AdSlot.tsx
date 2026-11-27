"use client";

import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

export type AdVariant = "horizontal" | "vertical";

interface AdSlotProps {
  variant: AdVariant;
  slotId?: string;
  label?: string;
  className?: string;
}

const ADS_ENABLED = process.env.NEXT_PUBLIC_ADS_ENABLED === "true";
const ADSENSE_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim() ?? "";

export default function AdSlot({
  variant,
  slotId,
  label = "Advertisement",
  className = "",
}: AdSlotProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const pushedRef = useRef(false);
  const [visible, setVisible] = useState(false);

  const resolvedSlot =
    slotId ||
    (variant === "horizontal"
      ? process.env.NEXT_PUBLIC_ADSENSE_SLOT_HORIZONTAL?.trim()
      : process.env.NEXT_PUBLIC_ADSENSE_SLOT_VERTICAL?.trim()) ||
    "";

  const isLiveAdSense = ADS_ENABLED && Boolean(ADSENSE_CLIENT) && Boolean(resolvedSlot);

  useEffect(() => {
    if (!isLiveAdSense || !hostRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" }
    );
    observer.observe(hostRef.current);
    return () => observer.disconnect();
  }, [isLiveAdSense]);

  useEffect(() => {
    if (!isLiveAdSense || !visible || pushedRef.current) return;
    pushedRef.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {}
  }, [isLiveAdSense, visible]);

  const sizeClasses =
    variant === "horizontal"
      ? "w-full max-w-[728px] min-h-[90px] mx-auto"
      : "w-[160px] min-h-[600px]";

  return (
    <aside
      ref={hostRef}
      aria-label={isLiveAdSense ? label : undefined}
      aria-hidden={!isLiveAdSense}
      data-ad-variant={variant}
      className={`flex items-center justify-center overflow-hidden ${
        isLiveAdSense ? "rounded-xl border border-[var(--border)] bg-[var(--surface)]/70" : "pointer-events-none"
      } ${sizeClasses} ${className}`}
    >
      {isLiveAdSense && (
        <ins
          className="adsbygoogle block h-full w-full"
          style={{ display: "block" }}
          data-ad-client={ADSENSE_CLIENT}
          data-ad-slot={resolvedSlot}
          data-ad-format={variant === "horizontal" ? "horizontal" : "vertical"}
          data-full-width-responsive="true"
        />
      )}
    </aside>
  );
}
