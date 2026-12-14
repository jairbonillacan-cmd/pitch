"use client";

import React, { useId, useRef, useState } from "react";

export type GlossaryTermKey =
  | "momio_justo"
  | "valor"
  | "unidades"
  | "sellar"
  | "clv";

export interface GlossaryEntry {
  readonly key: GlossaryTermKey;
  readonly term: string;
  readonly summary: string;
  readonly example?: string;
}

export const GLOSSARY_DICTIONARY: Readonly<Record<GlossaryTermKey, GlossaryEntry>> =
  Object.freeze({
    momio_justo: {
      key: "momio_justo",
      term: "Momio justo",
      summary:
        "Es el precio real que debería pagar una selección según su probabilidad estimada, sin la comisión de la casa.",
      example:
        "Si el momio justo es 1.90 y la casa ofrece 2.05, te están pagando mejor de lo justo.",
    },
    valor: {
      key: "valor",
      term: "Valor (EV+)",
      summary:
        "Aparece cuando la casa paga un momio más alto que el momio justo. No asegura ganar hoy, pero suma ventaja a largo plazo.",
      example:
        "Un +4 % de valor indica que el precio de la casa supera la referencia justa.",
    },
    unidades: {
      key: "unidades",
      term: "Unidades (u)",
      summary:
        "Es tu medida estándar de apuesta para llevar control y comparar resultados con orden sin mostrar dinero real.",
      example:
        "Si 1u vale $250 MXN en tus ajustes privados, 2u equivalen a $500 MXN.",
    },
    sellar: {
      key: "sellar",
      term: "Sellar un pick",
      summary:
        "Al guardar tu pick se registran fecha, hora y momio exactos. Al iniciar el partido queda sellado y ya no se puede editar.",
    },
    clv: {
      key: "clv",
      term: "CLV (ventaja contra el cierre)",
      summary:
        "Compara el momio que tomaste contra el precio de cierre antes de iniciar el partido. Mejorar el cierre de forma constante suele anticipar buenos resultados.",
      example:
        "Un CLV de +3 % significa que entraste a un mejor precio que el cierre del mercado.",
    },
  });

export interface GlossaryHintProps {
  readonly term: GlossaryTermKey;
  readonly align?: "start" | "end";
  readonly className?: string;
}

function supportsNativePopover(panel: HTMLSpanElement | null): boolean {
  return (
    typeof HTMLElement !== "undefined" &&
    Object.hasOwn(HTMLElement.prototype, "popover") &&
    panel !== null &&
    typeof panel.showPopover === "function" &&
    typeof panel.hidePopover === "function"
  );
}

function readToggleEventOpen(
  event: React.ToggleEvent<HTMLSpanElement>,
  panel: HTMLSpanElement | null,
): boolean {
  const native = event.nativeEvent;
  if (typeof native === "object" && native !== null && "newState" in native) {
    return Reflect.get(native, "newState") === "open";
  }
  if (panel && typeof panel.matches === "function") {
    try {
      return panel.matches(":popover-open");
    } catch (err) {
      void err;
    }
  }
  return false;
}

export function GlossaryHint({
  term,
  align = "start",
  className,
}: GlossaryHintProps): React.JSX.Element {
  const entry = GLOSSARY_DICTIONARY[term];
  const uid = useId().replace(/:/g, "");
  const popoverId = `pl-glossary-${term}-${uid}`;
  const titleId = `${popoverId}-title`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState<boolean>(false);
  const [fallbackMode, setFallbackMode] = useState<boolean>(false);

  const positionPanel = (): void => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!trigger || !panel || typeof window === "undefined") return;
    const rect = trigger.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth || 360;
    const viewportHeight = window.innerHeight || 640;
    const panelWidth = Math.min(296, Math.max(220, viewportWidth - 24));
    const rawLeft = align === "end" ? rect.right - panelWidth : rect.left;
    const clampedLeft = Math.max(12, Math.min(rawLeft, viewportWidth - panelWidth - 12));
    const preferAbove = rect.bottom + 188 > viewportHeight && rect.top > 188;
    const top = preferAbove
      ? Math.max(12, rect.top - 176)
      : Math.min(viewportHeight - 160, rect.bottom + 8);
    panel.style.setProperty("--pl-glossary-top", `${Math.round(top)}px`);
    panel.style.setProperty("--pl-glossary-left", `${Math.round(clampedLeft)}px`);
    panel.style.setProperty("--pl-glossary-width", `${Math.round(panelWidth)}px`);
  };

  const closePopover = (restoreFocus: boolean): void => {
    const panel = panelRef.current;
    if (supportsNativePopover(panel) && panel) {
      try {
        panel.hidePopover();
      } catch (err) {
        void err;
      }
    }
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const accessibleLabel = `¿Qué significa ${entry.term}?`;

  return (
    <span
      className={[
        "pl-glossary-wrap relative inline-flex items-center align-middle",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      data-glossary-term={term}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          closePopover(true);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={popoverId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={popoverId}
        data-glossary-trigger={term}
        className="pl-glossary-trigger inline-flex items-center justify-center min-w-11 min-h-11 -m-2.5 [@media(min-width:768px)_and_(pointer:fine)]:min-w-6 [@media(min-width:768px)_and_(pointer:fine)]:min-h-6 [@media(min-width:768px)_and_(pointer:fine)]:m-0 rounded-full border-0 bg-transparent p-0 cursor-pointer select-none"
        onClick={(event) => {
          event.stopPropagation();
          positionPanel();
          if (!supportsNativePopover(panelRef.current)) {
            setFallbackMode(true);
            setOpen((prev) => !prev);
          }
        }}
      >
        <span
          className="pl-glossary-glyph inline-flex items-center justify-center size-5 rounded-full border text-[11px] font-extrabold leading-none"
          style={{
            background: "var(--pl-surface-elevated)",
            borderColor: "var(--pl-border-strong)",
            color: "var(--pl-text-secondary)",
          }}
          aria-hidden="true"
        >
          ?
        </span>
        <span className="sr-only">{accessibleLabel}</span>
      </button>

      {fallbackMode && open ? (
        <span
          className="pl-glossary-backdrop fixed inset-0 z-[69] bg-transparent"
          data-glossary-dismiss=""
          aria-hidden="true"
          onClick={(event) => {
            event.stopPropagation();
            closePopover(false);
          }}
        />
      ) : null}

      <span
        id={popoverId}
        ref={panelRef}
        popover="auto"
        role="dialog"
        aria-labelledby={titleId}
        data-glossary-panel={term}
        data-open={open ? "true" : "false"}
        onToggle={(event) => {
          const nextOpen = readToggleEventOpen(event, panelRef.current);
          setOpen(nextOpen);
          if (nextOpen) {
            positionPanel();
          }
        }}
        className={[
          "pl-glossary-popover fixed m-0 z-[70] rounded-xl border p-3.5 text-left",
          open ? "flex flex-col gap-2" : "hidden",
        ].join(" ")}
        style={{
          top: "var(--pl-glossary-top, 50%)",
          left: "var(--pl-glossary-left, 50%)",
          width: "var(--pl-glossary-width, min(296px, calc(100vw - 24px)))",
          maxWidth: "calc(100vw - 24px)",
          background: "var(--pl-surface-elevated)",
          borderColor: "var(--pl-border-strong)",
          color: "var(--pl-text)",
          boxShadow: "var(--shadow-overlay)",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <span className="pl-glossary-head flex items-center justify-between gap-2">
          <strong
            id={titleId}
            className="pl-glossary-title text-xs font-extrabold leading-snug"
            style={{ color: "var(--pl-text)" }}
          >
            {entry.term}
          </strong>
          <button
            type="button"
            data-glossary-close=""
            className="pl-glossary-close inline-flex items-center justify-center rounded-lg border-0 bg-transparent text-[var(--pl-text-secondary)] hover:bg-[var(--pl-surface-hover)] hover:text-[var(--pl-text)] cursor-pointer shrink-0"
            aria-label={`Cerrar definición de ${entry.term}`}
            onClick={(event) => {
              event.stopPropagation();
              closePopover(true);
            }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </span>
        <span
          className="pl-glossary-summary block m-0 text-xs leading-relaxed"
          style={{ color: "var(--pl-text-secondary)" }}
        >
          {entry.summary}
        </span>
        {entry.example ? (
          <span
            className="pl-glossary-example block m-0 rounded-lg border px-2.5 py-2 text-[11px] leading-snug"
            style={{
              background: "var(--pl-surface)",
              borderColor: "var(--pl-border)",
              color: "var(--pl-text-secondary)",
            }}
          >
            {entry.example}
          </span>
        ) : null}
      </span>
    </span>
  );
}
