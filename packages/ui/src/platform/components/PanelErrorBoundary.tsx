"use client";

import React from "react";

export type PanelErrorBoundaryVariant = "panel" | "drawer" | "inline";

export interface PanelErrorBoundaryProps {
  readonly title?: string;
  readonly variant?: PanelErrorBoundaryVariant;
  readonly resetKeys?: readonly unknown[];
  readonly onClose?: () => void;
  readonly onRetry?: () => void;
  readonly fallback?: React.ReactNode;
  readonly children: React.ReactNode;
}

interface PanelErrorBoundaryState {
  readonly hasError: boolean;
  readonly isChunkError: boolean;
  readonly resetCount: number;
}

const CHUNK_LOAD_ERROR_RE =
  /ChunkLoadError|Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed/i;

const MAX_CAUSE_DEPTH = 4;

function isChunkLoadFailure(error: unknown, depth = 0): boolean {
  if (!error || depth >= MAX_CAUSE_DEPTH) return false;
  if (typeof error === "string") {
    return CHUNK_LOAD_ERROR_RE.test(error);
  }
  if (typeof error !== "object") return false;
  if ("name" in error && error.name === "ChunkLoadError") return true;
  if (
    "message" in error &&
    typeof error.message === "string" &&
    CHUNK_LOAD_ERROR_RE.test(error.message)
  ) {
    return true;
  }
  if ("cause" in error && error.cause !== undefined) {
    return isChunkLoadFailure(error.cause, depth + 1);
  }
  return false;
}

function haveResetKeysChanged(
  prev: readonly unknown[] | undefined,
  next: readonly unknown[] | undefined,
): boolean {
  if (prev === next) return false;
  if (!prev || !next || prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i += 1) {
    if (!Object.is(prev[i], next[i])) return true;
  }
  return false;
}

function defaultTitleForVariant(variant: PanelErrorBoundaryVariant): string {
  if (variant === "inline") return "Bloque no disponible";
  return "Panel temporalmente no disponible";
}

function containerClassForVariant(variant: PanelErrorBoundaryVariant): string {
  if (variant === "drawer") {
    return "p-4 sm:p-5 space-y-4";
  }
  if (variant === "inline") {
    return "rounded-lg border border-[var(--pl-border)] bg-[var(--pl-surface)] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2";
  }
  return "rounded-xl border border-[var(--pl-border)] bg-[var(--pl-surface)] p-4 sm:p-5 space-y-4";
}

export class PanelErrorBoundary extends React.Component<
  PanelErrorBoundaryProps,
  PanelErrorBoundaryState
> {
  constructor(props: PanelErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, isChunkError: false, resetCount: 0 };
  }

  static getDerivedStateFromError(error: unknown): Partial<PanelErrorBoundaryState> {
    return {
      hasError: true,
      isChunkError: isChunkLoadFailure(error),
    };
  }

  override componentDidUpdate(prevProps: PanelErrorBoundaryProps): void {
    if (this.state.hasError && haveResetKeysChanged(prevProps.resetKeys, this.props.resetKeys)) {
      this.resetBoundary();
    }
  }

  private resetBoundary(): void {
    this.setState((prev) => ({
      hasError: false,
      isChunkError: false,
      resetCount: prev.resetCount + 1,
    }));
  }

  private handlePrimaryAction = (): void => {
    if (this.state.isChunkError) {
      if (this.props.onRetry) {
        this.props.onRetry();
        this.resetBoundary();
        return;
      }
      if (typeof window !== "undefined" && typeof window.location?.reload === "function") {
        try {
          window.location.reload();
        } catch (err) {
          void err;
        }
      }
      return;
    }
    this.props.onRetry?.();
    this.resetBoundary();
  };

  override render(): React.ReactNode {
    if (!this.state.hasError) {
      return (
        <React.Fragment key={this.state.resetCount}>
          {this.props.children}
        </React.Fragment>
      );
    }

    if (this.props.fallback !== undefined) {
      return this.props.fallback;
    }

    const variant: PanelErrorBoundaryVariant = this.props.variant ?? "panel";
    const isChunk = this.state.isChunkError;
    const heading = isChunk
      ? "Actualizamos PitchLab"
      : (this.props.title ?? defaultTitleForVariant(variant));
    const description = isChunk
      ? "Recarga la página para cargar la versión más reciente sin perder tu sesión."
      : "No pudimos mostrar esta vista. Reintenta; tu sesión sigue activa.";
    const primaryLabel = isChunk ? "Recargar página" : "Reintentar";
    const isInline = variant === "inline";

    return (
      <div
        className={containerClassForVariant(variant)}
        role="alert"
        data-error-boundary-variant={variant}
      >
        <div className={isInline ? "space-y-0.5 min-w-0" : "space-y-1.5"}>
          {isInline ? (
            <p className="m-0 text-sm font-semibold text-[var(--pl-text)]">{heading}</p>
          ) : (
            <h2 className="m-0 text-base font-bold text-[var(--pl-text)]">{heading}</h2>
          )}
          <p
            className={
              isInline
                ? "m-0 text-xs text-[var(--pl-text-secondary)]"
                : "m-0 text-sm text-[var(--pl-text-secondary)]"
            }
          >
            {description}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={this.handlePrimaryAction}
            className="pl-btn-glass min-h-11 px-4 text-sm font-semibold"
          >
            {primaryLabel}
          </button>
          {this.props.onClose ? (
            <button
              type="button"
              onClick={this.props.onClose}
              className="pl-btn-glass min-h-11 px-4 text-sm"
            >
              Cerrar
            </button>
          ) : null}
        </div>
      </div>
    );
  }
}
