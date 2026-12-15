"use client";

import React, { useRef, useState } from "react";
import { parseStrictFiniteNumber } from "@pitchlab/contracts/client";
import { formatOddsValue, pickReferenceDecimal } from "../access-guard";
import { useMediaQuery, useSafeEffect } from "../hooks";
import {
  useModalOverlayState,
  usePlatformActions,
  usePlatformCore,
} from "../platform-contexts";
import { MaestroIcon } from "./MaestroIcon";
import { TopLayerModalDialog } from "./TopLayerModalDialog";

export function PickComposerModal(): React.JSX.Element | null {
  const { oddsFormat } = usePlatformCore();
  const { closeComposer, sealPickToJournal } = usePlatformActions();
  const { composerPick } = useModalOverlayState();
  const [units, setUnits] = useState<number>(1.5);
  const [userDec, setUserDec] = useState<string>("1.95");
  const [oddsMode, setOddsMode] = useState<"observed" | "manual">("observed");
  const [note, setNote] = useState<string>("");
  const [sealing, setSealing] = useState<boolean>(false);
  const sealingRef = useRef<boolean>(false);
  const isCompactOrCoarse = useMediaQuery("(max-width: 768px), (pointer: coarse)", false);

  useSafeEffect(() => {
    if (composerPick) {
      setUnits(composerPick.suggestedUnits);
      setUserDec(pickReferenceDecimal(composerPick).toFixed(2));
      setOddsMode("observed");
      setNote("");
      sealingRef.current = false;
      setSealing(false);
    }
  }, [composerPick]);

  if (!composerPick) return null;

  const parsedDec = Math.max(
    1.05,
    parseStrictFiniteNumber(userDec.replace(",", ".")) || pickReferenceDecimal(composerPick),
  );
  const clvLivePct =
    Math.round((parsedDec / composerPick.fairDecimal - 1) * 1000) / 10;
  const evLivePct = Math.round((composerPick.p * parsedDec - 1) * 1000) / 10;
  const edgeLive = Math.round((composerPick.p - 1 / parsedDec) * 1000) / 10;

  const valuePresetDec =
    parseStrictFiniteNumber((composerPick.fairDecimal * 1.05).toFixed(2)) ??
    composerPick.fairDecimal;
  const quickPresets = [
    {
      id: "fair",
      label: "Justa",
      dec:
        parseStrictFiniteNumber(composerPick.fairDecimal.toFixed(2)) ??
        composerPick.fairDecimal,
      mode: "manual" as const,
    },
    {
      id: "market",
      label: "Mercado",
      dec:
        parseStrictFiniteNumber(pickReferenceDecimal(composerPick).toFixed(2)) ??
        pickReferenceDecimal(composerPick),
      mode: "observed" as const,
    },
    {
      id: "value",
      label: "Valor +5%",
      dec: valuePresetDec,
      mode: "manual" as const,
    },
  ];

  const stepUnits = (delta: number) => {
    setUnits((u) => {
      const next = Math.round((u + delta) * 100) / 100;
      return Math.min(5, Math.max(0.25, next));
    });
  };

  const handleSeal = () => {
    if (sealingRef.current || sealing) return;
    sealingRef.current = true;
    setSealing(true);
    const submission: unknown = sealPickToJournal(
      composerPick,
      units,
      parsedDec,
      note || undefined,
    );
    if (submission instanceof Promise) {
      void submission.finally(() => {
        sealingRef.current = false;
        setSealing(false);
      });
    }
  };

  return (
    <TopLayerModalDialog
      open={Boolean(composerPick)}
      onClose={closeComposer}
      ariaLabelledBy="composer-modal-title"
      maxWidth="30rem"
    >
      <div className="glass-lens glass-ring glass-ring--featured relative overflow-hidden w-full rounded-2xl p-6">
        <div className="relative z-10 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="pl-pill pl-pill--brand inline-flex items-center gap-1">
                  <MaestroIcon name="shield" size={12} />
                  Sellado antes del partido
                </span>
                <span className="pl-pill pl-pill--neutral">{composerPick.categoryLabel}</span>
              </div>
              <h2
                id="composer-modal-title"
                className="m-0 mt-2 text-lg font-extrabold leading-snug"
              >
                {composerPick.label}
              </h2>
              <p
                className="m-0 mt-0.5 text-xs"
                style={{ color: "var(--pl-text-muted)" }}
              >
                {composerPick.leagueLabel} · {composerPick.matchLabel}
              </p>
            </div>
            <button
              type="button"
              className="pl-btn-glass min-h-11 min-w-11 px-2.5 shrink-0"
              aria-label="Cerrar ventana de sellado"
              onClick={closeComposer}
            >
              <MaestroIcon name="x" size={15} />
            </button>
          </div>

          <div className="ticket-perf" />

          <p
            className="m-0 text-xs leading-relaxed [text-wrap:pretty]"
            style={{ color: "var(--pl-text-muted)" }}
            data-composer-seal-hint=""
          >
            Se guarda con hora exacta y queda sellado al iniciar el partido sin poder editarse. 1u
            representa tu apuesta base para medir tu récord de forma pareja.
          </p>

          <div className="grid grid-cols-3 gap-2.5 text-sm">
            <div
              className="glass-card glass-ring rounded-xl p-3"
              style={{ background: "var(--pl-surface)" }}
            >
              <span
                className="block text-[11px]"
                style={{ color: "var(--pl-text-muted)" }}
              >
                Prob. Suite
              </span>
              <strong className="num text-base font-extrabold">
                {(composerPick.p * 100).toFixed(1)} %
              </strong>
            </div>
            <div
              className="glass-card glass-ring rounded-xl p-3"
              style={{ background: "var(--pl-surface)" }}
            >
              <span
                className="block text-[11px]"
                style={{ color: "var(--pl-text-muted)" }}
              >
                Momio justo
              </span>
              <strong className="num text-base font-extrabold">
                {formatOddsValue(composerPick.fairDecimal, oddsFormat)}
              </strong>
            </div>
            <div
              className="glass-card glass-ring rounded-xl p-3"
              style={{ background: "var(--pl-surface)" }}
            >
              <span
                className="block text-[11px]"
                style={{ color: "var(--pl-text-muted)" }}
              >
                Retorno est.
              </span>
              <strong
                className="num text-base font-extrabold"
                style={{ color: "var(--pl-success)" }}
              >
                {(units * parsedDec).toFixed(2)}u
              </strong>
            </div>
          </div>

          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="block text-sm font-semibold">
                  Unidades simuladas (0.25u – 5.0u)
                </span>
                <span
                  className="block text-xs"
                  style={{ color: "var(--pl-text-muted)" }}
                >
                  Sube o baja de 0.25u en 0.25u
                </span>
              </div>
              <div
                className="sl-stepper glass-ring"
                role="group"
                aria-label="Ajustar unidades"
              >
                <button
                  type="button"
                  aria-label="Restar un cuarto de unidad"
                  disabled={units <= 0.25}
                  onClick={() => stepUnits(-0.25)}
                >
                  <MaestroIcon name="minus" size={14} />
                </button>
                <span className="num font-extrabold">{units.toFixed(2)}u</span>
                <button
                  type="button"
                  aria-label="Sumar un cuarto de unidad"
                  disabled={units >= 5}
                  onClick={() => stepUnits(0.25)}
                >
                  <MaestroIcon name="plus" size={14} />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="composer-odds-input"
                  className="text-xs font-semibold"
                >
                  Tu momio en decimal
                </label>
                <div
                  className="seg-well glass-ring"
                  role="group"
                  aria-label="Modo de captura de cuota"
                >
                  <button
                    type="button"
                    className="seg-btn min-h-11 md:min-h-7 px-2.5 text-[11px]"
                    aria-pressed={oddsMode === "observed"}
                    onClick={() => {
                      setOddsMode("observed");
                      setUserDec(pickReferenceDecimal(composerPick).toFixed(2));
                    }}
                  >
                    Cuota observada
                  </button>
                  <button
                    type="button"
                    className="seg-btn min-h-11 md:min-h-7 px-2.5 text-[11px]"
                    aria-pressed={oddsMode === "manual"}
                    onClick={() => setOddsMode("manual")}
                  >
                    Manual
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {quickPresets.map((preset) => {
                  const isActive =
                    Math.abs(parsedDec - preset.dec) < 0.005 &&
                    oddsMode === preset.mode;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setOddsMode(preset.mode);
                        setUserDec(preset.dec.toFixed(2));
                      }}
                      className="pl-btn-glass min-h-11 md:min-h-7 px-2.5 text-xs num inline-flex items-center gap-1"
                      style={
                        isActive
                          ? {
                              borderColor: "var(--pl-pill-brand-border)",
                              background: "var(--pl-pill-brand-bg)",
                              color: "var(--pl-pill-brand-fg)",
                            }
                          : undefined
                      }
                    >
                      <span>{preset.label}</span>
                      <span className="font-extrabold">
                        {preset.dec.toFixed(2)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <input
                  id="composer-odds-input"
                  type="text"
                  autoFocus={!isCompactOrCoarse}
                  inputMode="decimal"
                  value={userDec}
                  onChange={(e) => {
                    setOddsMode("manual");
                    setUserDec(e.target.value);
                  }}
                  className="glass-input w-full px-3 py-2 text-base md:text-sm num font-bold"
                />
                <span
                  className={`pl-pill num shrink-0 ${
                    evLivePct >= 0 ? "pl-pill--success" : "pl-pill--warning"
                  }`}
                >
                  Ventaja {clvLivePct >= 0 ? "+" : ""}
                  {clvLivePct.toFixed(1)} % · Valor esperado {evLivePct >= 0 ? "+" : ""}
                  {evLivePct.toFixed(1)} %
                </span>
              </div>

              <p
                className="m-0 text-xs num font-semibold"
                style={{
                  color:
                    edgeLive >= 0 ? "var(--pl-success)" : "var(--pl-warning)",
                }}
              >
                {edgeLive >= 0
                  ? `Ventaja positiva +${edgeLive.toFixed(1)} pts sobre la cuota (${oddsMode === "observed" ? "Cuota observada" : "Captura manual"})`
                  : `Margen en contra ${edgeLive.toFixed(1)} pts frente al momio justo`}
              </p>
            </div>

            <div>
              <label
                htmlFor="composer-note-input"
                className="block text-xs font-semibold mb-1"
              >
                Nota táctica opcional
              </label>
              <input
                id="composer-note-input"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej. Tomada antes del reporte de bajas"
                className="glass-input w-full px-3 py-2 text-base md:text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              className="pl-btn-glass min-h-11"
              onClick={closeComposer}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="pl-btn-primary min-h-11 inline-flex items-center gap-1.5 num"
              disabled={sealing}
              aria-busy={sealing}
              onClick={handleSeal}
            >
              <MaestroIcon name="check" size={15} />
              {sealing ? "Sellando..." : `Sellar en Mi récord (${units.toFixed(2)}u)`}
            </button>
          </div>
        </div>
      </div>
    </TopLayerModalDialog>
  );
}

