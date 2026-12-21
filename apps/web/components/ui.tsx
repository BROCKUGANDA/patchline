"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Animates a number only when the underlying value actually changes. */
export function AnimatedCounter({ value, className }: { value: number; className?: string }) {
  const [display, setDisplay] = useState(value);
  const previous = useRef(value);
  const reduceMotion = useRef(false);

  useEffect(() => {
    reduceMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  useEffect(() => {
    if (previous.current === value) return;
    const from = previous.current;
    previous.current = value;
    if (reduceMotion.current) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    const duration = 450;
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setDisplay(Math.round(from + (value - from) * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <span className={className}>{display}</span>;
}

/** Network-trace loading sequence: a signal travelling across connected nodes. */
export function SignalLoader({ label = "Connecting" }: { label?: string }) {
  return (
    <div className="center" style={{ padding: 24, gap: 10 }} role="status" aria-live="polite">
      <svg width="160" height="28" viewBox="0 0 160 28" aria-hidden="true">
        <path d="M6 14h30l14-8 16 16 16-16 14 8h58" stroke="var(--border)" strokeWidth="1.5" fill="none" />
        <circle r="3" fill="var(--signal-lime)">
          <animateMotion dur="1.4s" repeatCount="indefinite" path="M6 14h30l14-8 16 16 16-16 14 8h58" />
        </circle>
      </svg>
      <span className="muted small">{label}…</span>
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" strokeWidth="1.4" aria-hidden="true">
        <circle cx="6" cy="12" r="2.5" />
        <circle cx="18" cy="12" r="2.5" />
        <path d="M8.5 12h2" strokeDasharray="1.5 2" />
        <path d="M11 12h2" strokeDasharray="1.5 2" />
        <path d="M13.5 12h2" strokeDasharray="1.5 2" />
      </svg>
      <strong>{title}</strong>
      <span className="small">{hint}</span>
      {action}
    </div>
  );
}

/** Collapsible section with a smooth expansion. */
export function Disclosure({ title, children, defaultOpen = false }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button
        type="button"
        className="btn ghost full"
        aria-expanded={open}
        style={{ justifyContent: "space-between" }}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{title}</span>
        <span aria-hidden="true" style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }}>›</span>
      </button>
      {open && <div className="mt-8">{children}</div>}
    </div>
  );
}

/** Optional haptic feedback where the browser exposes it; silent no-op elsewhere. */
export function haptic(pattern: number | number[] = 12): void {
  if (typeof window === "undefined") return;
  try {
    if (window.localStorage.getItem("patchline.haptics") === "off") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  } catch {
    // storage or matchMedia unavailable: fall through
  }
  if (typeof navigator !== "undefined" && "vibrate" in navigator && typeof navigator.vibrate === "function") {
    navigator.vibrate(pattern);
  }
}

export function useHapticsEnabled(): [boolean, (v: boolean) => void] {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    setEnabled(localStorage.getItem("patchline.haptics") !== "off");
  }, []);
  const update = (v: boolean) => {
    localStorage.setItem("patchline.haptics", v ? "on" : "off");
    setEnabled(v);
  };
  return [enabled, update];
}
