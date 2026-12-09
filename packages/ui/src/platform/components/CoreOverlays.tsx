"use client";

import React, { useRef, useState } from "react";
import { useSafeEffect } from "../hooks";
import {
  useOverlayState,
  usePlatformActions,
  usePlatformCore,
} from "../platform-provider";
import type { ViewerRole } from "../types";
import { MaestroIcon } from "./MaestroIcon";
import { TopLayerModalDialog } from "./TopLayerModalDialog";

function isClubAppRoute(path: string): boolean {
  return path === "/app" || path.startsWith("/app/");
}

export function RoleSimulatorBar({
  activePath,
}: {
  activePath?: string;
} = {}): React.JSX.Element | null {
  const { allowRoleSimulation, viewerRole } = usePlatformCore();
  const { setViewerRole } = usePlatformActions();
  const [expanded, setExpanded] = useState<boolean>(false);
  const [clientPath, setClientPath] = useState<string>(activePath ?? "");

  useSafeEffect(() => {
    if (activePath !== undefined) {
      setClientPath(activePath);
      return;
    }
    try {
      setClientPath(window.location.pathname);
    } catch (err) {
      void err;
    }
  }, [activePath]);

  const effectivePath = activePath ?? clientPath;
  if (!allowRoleSimulation || !isClubAppRoute(effectivePath)) return null;

  const roles: Array<{ id: ViewerRole; label: string; short: string }> = [
    { id: "visitor", label: "Visitante (Cero-Fuga)", short: "Visitante" },
    { id: "member", label: "Socio Pase PitchLab Ultra", short: "Socio" },
    { id: "tipster", label: "Tipster (@sofia_nfl)", short: "Tipster" },
    { id: "admin", label: "Admin Founder", short: "Admin" },
  ];

  const activeRole = roles.find((r) => r.id === viewerRole) ?? roles[0]!;

  return (
    <div
      className="role-sim-pill glass-pill-bar glass-ring hidden lg:inline-flex h-auto self-end"
      role="region"
      aria-label="Simulador de rol de usuario"
      data-role-simulator=""
    >
      <button
        type="button"
        className="seg-btn text-xs min-h-7 px-2.5 inline-flex items-center gap-1.5"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <MaestroIcon
          name="eye"
          size={13}
          style={{ color: "var(--pl-brand)" }}
        />
        <span style={{ color: "var(--pl-brand)" }} className="font-extrabold">
          Rol:
        </span>
        <span>{activeRole.short}</span>
        <span aria-hidden="true">{expanded ? "✕" : "▾"}</span>
      </button>
      {expanded
        ? roles.map((r) => (
            <button
              key={r.id}
              type="button"
              className="seg-btn text-xs min-h-7 px-2.5"
              aria-pressed={viewerRole === r.id}
              data-sim-role={r.id}
              onClick={() => {
                setViewerRole(r.id);
                setExpanded(false);
              }}
            >
              {r.label}
            </button>
          ))
        : null}
    </div>
  );
}

export function ConfirmActionDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancelar",
  tone = "danger",
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "brand";
  onConfirm: () => void;
  onCancel: () => void;
}): React.JSX.Element | null {
  const titleId = React.useId();
  const descId = React.useId();

  return (
    <TopLayerModalDialog
      open={open}
      onClose={onCancel}
      ariaLabelledBy={titleId}
      maxWidth="24rem"
    >
      <div className="p-5 space-y-4" data-confirm-action-dialog="">
        <div className="space-y-1.5">
          <h2 id={titleId} className="m-0 text-base font-extrabold">
            {title}
          </h2>
          <p id={descId} className="m-0 text-xs leading-relaxed" style={{ color: "var(--pl-text-secondary)" }}>
            {description}
          </p>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            autoFocus
            className="pl-btn-glass min-h-11 px-4 text-xs font-bold"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={tone === "danger" ? "pl-btn-danger min-h-11 px-4 text-xs font-bold" : "pl-btn-primary min-h-11 px-4 text-xs font-bold"}
            data-confirm-action-btn=""
            onClick={() => {
              onConfirm();
              onCancel();
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </TopLayerModalDialog>
  );
}

export type RenderedToastItem = {
  id: string;
  tone: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  closing?: boolean;
};

export function computeNextRenderedToasts(
  prev: readonly RenderedToastItem[],
  toasts: readonly Omit<RenderedToastItem, "closing">[],
): { next: RenderedToastItem[]; newlyClosingIds: string[] } {
  const activeMap = new Map(toasts.map((t) => [t.id, t]));
  const prevMap = new Map(prev.map((item) => [item.id, item]));
  const next: RenderedToastItem[] = [];
  const newlyClosingIds: string[] = [];

  for (const item of prev) {
    const fresh = activeMap.get(item.id);
    if (fresh) {
      next.push({ ...fresh, closing: false });
    } else if (!item.closing) {
      newlyClosingIds.push(item.id);
      next.push({ ...item, closing: true });
    } else {
      next.push(item);
    }
  }

  for (const t of toasts) {
    if (!prevMap.has(t.id)) {
      next.push({ ...t, closing: false });
    }
  }

  return { next, newlyClosingIds };
}

function areRenderedToastsEqual(
  a: readonly RenderedToastItem[],
  b: readonly RenderedToastItem[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const ai = a[i];
    const bi = b[i];
    if (
      !ai ||
      !bi ||
      ai.id !== bi.id ||
      ai.tone !== bi.tone ||
      ai.text !== bi.text ||
      ai.actionLabel !== bi.actionLabel ||
      ai.onAction !== bi.onAction ||
      Boolean(ai.closing) !== Boolean(bi.closing)
    ) {
      return false;
    }
  }
  return true;
}

export function ToastViewport(): React.JSX.Element | null {
  const { toasts } = useOverlayState();
  const { dismissToast, setToastPaused } = usePlatformActions();
  const [rendered, setRendered] = useState<RenderedToastItem[]>(() =>
    toasts.map((t) => ({ ...t, closing: false })),
  );
  const prevRenderedRef = useRef<RenderedToastItem[]>(rendered);
  const closingTimersRef = useRef<Map<string, number>>(new Map());

  useSafeEffect(() => {
    const timers = closingTimersRef.current;
    for (const toast of toasts) {
      const pendingTimer = timers.get(toast.id);
      if (pendingTimer !== undefined) {
        window.clearTimeout(pendingTimer);
        timers.delete(toast.id);
      }
    }

    const prev = prevRenderedRef.current;
    const { next, newlyClosingIds } = computeNextRenderedToasts(prev, toasts);
    if (!areRenderedToastsEqual(prev, next)) {
      prevRenderedRef.current = next;
      setRendered(next);
    }

    for (const id of newlyClosingIds) {
      if (timers.has(id)) continue;
      const timerId = window.setTimeout(() => {
        timers.delete(id);
        const current = prevRenderedRef.current;
        const filtered = current.filter(
          (item) => !(item.id === id && item.closing),
        );
        if (filtered.length !== current.length) {
          prevRenderedRef.current = filtered;
          setRendered(filtered);
        }
      }, 260);
      timers.set(id, timerId);
    }
  }, [toasts]);

  useSafeEffect(() => {
    const timers = closingTimersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  if (rendered.length === 0) return null;

  return (
    <div
      className="pl-toast-viewport"
      aria-live="polite"
    >
      {rendered.map((t) => (
        <div
          key={t.id}
          data-closing={t.closing ? "" : undefined}
          aria-hidden={t.closing ? true : undefined}
          inert={t.closing ? true : undefined}
          className="pl-toast-item glass-pill-bar glass-ring rounded-xl px-4 py-2.5 text-xs font-semibold shadow-lg flex items-center gap-2.5"
          onMouseEnter={() => {
            if (t.actionLabel) setToastPaused(t.id, true);
          }}
          onMouseLeave={() => {
            if (t.actionLabel) setToastPaused(t.id, false);
          }}
          onFocusCapture={() => {
            if (t.actionLabel) setToastPaused(t.id, true);
          }}
          onBlurCapture={() => {
            if (t.actionLabel) setToastPaused(t.id, false);
          }}
        >
          <span
            className="dot"
            aria-hidden="true"
            style={{
              color:
                t.tone === "success"
                  ? "var(--pl-success)"
                  : t.tone === "warning"
                    ? "var(--pl-warning)"
                    : t.tone === "danger"
                      ? "var(--pl-danger)"
                      : "var(--pl-brand)",
            }}
          />
          <span className="flex-1 min-w-0">{t.text}</span>
          {t.actionLabel && t.onAction ? (
            <button
              type="button"
              className="pl-toast-action-btn"
              data-toast-undo=""
              disabled={Boolean(t.closing)}
              tabIndex={t.closing ? -1 : undefined}
              onClick={() => {
                t.onAction?.();
                dismissToast(t.id);
              }}
            >
              {t.actionLabel}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

