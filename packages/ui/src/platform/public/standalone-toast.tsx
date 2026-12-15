"use client";

import React, { useCallback, useRef, useState } from "react";
import { useSafeEffect } from "../hooks";

export type StandaloneToastTone = "default" | "success" | "warning" | "danger";

export interface StandaloneToastState {
  readonly id: number;
  readonly text: string;
  readonly tone: StandaloneToastTone;
}

const DEFAULT_TOAST_MS = 3800;

export function useStandaloneToast(): {
  readonly toast: StandaloneToastState | null;
  readonly showToast: (text: string, tone?: StandaloneToastTone, durationMs?: number) => void;
  readonly dismissToast: () => void;
} {
  const [toast, setToast] = useState<StandaloneToastState | null>(null);
  const timerRef = useRef<number | null>(null);
  const nextIdRef = useRef<number>(1);

  const dismissToast = useCallback(() => {
    if (timerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (text: string, tone: StandaloneToastTone = "default", durationMs = DEFAULT_TOAST_MS) => {
      if (timerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(timerRef.current);
      }
      const id = nextIdRef.current;
      nextIdRef.current += 1;
      setToast({ id, text, tone });
      if (typeof window !== "undefined") {
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          setToast(null);
        }, durationMs);
      }
    },
    [],
  );

  useSafeEffect(() => {
    return () => {
      if (timerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return { toast, showToast, dismissToast };
}

function accentColorForTone(tone: StandaloneToastTone): string {
  if (tone === "success") return "var(--pl-success)";
  if (tone === "warning") return "var(--pl-warning)";
  if (tone === "danger") return "var(--pl-danger)";
  return "var(--pl-brand)";
}

export function StandaloneToastViewport({
  toast,
  onDismiss,
}: {
  readonly toast: StandaloneToastState | null;
  readonly onDismiss: () => void;
}): React.JSX.Element | null {
  if (!toast) return null;
  return (
    <div
      role={toast.tone === "danger" ? "alert" : "status"}
      aria-live={toast.tone === "danger" ? "assertive" : "polite"}
      data-standalone-toast={toast.tone}
      className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 max-w-sm rounded-xl border border-[var(--pl-border-strong)] bg-[var(--pl-surface-elevated)] px-4 py-3 text-xs font-semibold text-[var(--pl-text)] flex items-center justify-between gap-3"
      style={{ borderInlineStart: `3px solid ${accentColorForTone(toast.tone)}` }}
    >
      <span className="leading-relaxed">{toast.text}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Cerrar aviso"
        className="shrink-0 min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border-0 bg-transparent text-[var(--pl-text-muted)] cursor-pointer"
      >
        ×
      </button>
    </div>
  );
}
