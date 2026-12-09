"use client";

import React, { useState } from "react";
import { useSafeEffect } from "../hooks";
import { MaestroIcon } from "./MaestroIcon";
import { TopLayerModalDialog } from "./TopLayerModalDialog";

export interface BetaPinSubmitResult {
  readonly ok: boolean;
  readonly error?: string;
}

export function BetaPinModalBase({
  open,
  onClose,
  onSubmitPin,
}: {
  open: boolean;
  onClose: () => void;
  onSubmitPin: (code: string) => Promise<BetaPinSubmitResult>;
}): React.JSX.Element | null {
  const [digits, setDigits] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);

  useSafeEffect(() => {
    if (!open) {
      setDigits("");
      setError("");
      setBusy(false);
    }
  }, [open]);

  const triggerVerify = async (code: string) => {
    setBusy(true);
    setError("");
    const res = await onSubmitPin(code);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? "Código incorrecto.");
      setDigits("");
    }
  };

  const handleDigit = (d: string) => {
    if (busy || digits.length >= 4) return;
    const next = `${digits}${d}`;
    setDigits(next);
    setError("");
    if (next.length === 4) {
      void triggerVerify(next);
    }
  };

  if (!open) return null;

  return (
    <TopLayerModalDialog
      open={open}
      onClose={onClose}
      ariaLabelledBy="beta-pin-modal-title"
      maxWidth="24rem"
    >
      <div className="pin-dialog glass-lens glass-ring glass-ring--featured relative overflow-hidden w-full rounded-2xl p-6">
        <div className="relative z-10 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="pl-pill pl-pill--brand inline-flex items-center gap-1">
                <MaestroIcon name="shield" size={12} />
                Acceso Inmediato de Socio
              </span>
              <h2
                id="beta-pin-modal-title"
                className="m-0 mt-2 text-lg font-extrabold"
              >
                Ingresa tu PIN de 4 dígitos
              </h2>
            </div>
            <button
              type="button"
              className="pl-btn-glass min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 px-2.5 inline-flex items-center justify-center"
              aria-label="Cerrar acceso con PIN"
              onClick={onClose}
            >
              <MaestroIcon name="x" size={15} />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2.5 py-1" aria-live="polite">
            {[0, 1, 2, 3].map((idx) => {
              const char = digits[idx] ?? "";
              return (
                <div
                  key={idx}
                  className="h-12 rounded-xl flex items-center justify-center text-xl font-extrabold num"
                  style={{
                    background: "var(--pl-surface-elevated)",
                    border: char
                      ? "1.5px solid var(--pl-brand)"
                      : "1px solid var(--pl-border)",
                  }}
                >
                  {char ? "•" : ""}
                </div>
              );
            })}
          </div>

          {error ? (
            <p
              className="pin-feedback error m-0 text-xs font-semibold text-center"
              role="alert"
              style={{ color: "var(--pl-danger)" }}
            >
              {error}
            </p>
          ) : (
            <p
              className="m-0 text-xs text-center"
              style={{ color: "var(--pl-text-muted)" }}
            >
              Sesión encriptada por 30 días en este dispositivo.
            </p>
          )}

          <div className="grid grid-cols-3 gap-2">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
              <button
                key={d}
                type="button"
                autoFocus={d === "1"}
                data-pin-digit={d}
                disabled={busy}
                className="pin-key pl-btn-glass h-11 text-base font-bold num"
                onClick={() => handleDigit(d)}
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              disabled={busy || digits.length === 0}
              className="pl-btn-glass h-11 text-xs font-semibold"
              onClick={() => setDigits("")}
            >
              Limpiar
            </button>
            <button
              type="button"
              data-pin-digit="0"
              disabled={busy}
              className="pin-key pl-btn-glass h-11 text-base font-bold num"
              onClick={() => handleDigit("0")}
            >
              0
            </button>
            <button
              type="button"
              disabled={busy || digits.length === 0}
              aria-label="Borrar último dígito"
              className="pl-btn-glass h-11 text-sm font-bold"
              onClick={() => setDigits((prev) => prev.slice(0, -1))}
            >
              ⌫
            </button>
          </div>
        </div>
      </div>
    </TopLayerModalDialog>
  );
}
