"use client";

import React, { useState } from "react";
import { sportForLeague } from "@pitchlab/contracts/client";
import { formatOddsValue } from "../access-guard";
import { normalizePickLabelWithUnit } from "../club/record/record-audit-helpers";
import { assessParlayRisk } from "../parlay-engine";
import {
  useParlayState,
  usePlatformActions,
  usePlatformCore,
} from "../platform-provider";
import { ConfirmActionDialog } from "./CoreOverlays";
import { MaestroIcon } from "./MaestroIcon";

export function ParlayFloatingDock(): React.JSX.Element | null {
  const { dataset, oddsFormat } = usePlatformCore();
  const { clearParlay, sealParlayToJournal, openShareTicket, navigateTo } = usePlatformActions();
  const { parlaySummary } = useParlayState();
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  if (parlaySummary.legs.length === 0) {
    return null;
  }

  const dockRisk = assessParlayRisk(parlaySummary);
  const dockRiskColor =
    dockRisk.tone === "success"
      ? "var(--pl-success)"
      : dockRisk.tone === "warning"
        ? "var(--pl-warning)"
        : dockRisk.tone === "danger"
          ? "var(--pl-danger)"
          : "var(--pl-brand)";

  return (
    <>
      <aside
        className="parlay-dock glass-pill-bar glass-ring"
        aria-label="Boleto combinado activo"
        data-parlay-dock=""
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="pl-pill pl-pill--brand num inline-flex items-center gap-1.5">
              <MaestroIcon name="layers" size={13} />
              {parlaySummary.legs.length}{" "}
              {parlaySummary.legs.length === 1 ? "pick" : "picks"}
            </span>
            <span
              className="pl-pill num text-xs font-extrabold"
              data-dock-risk={dockRisk.level}
              style={{ color: dockRiskColor }}
            >
              {dockRisk.shortLabel}
            </span>
            {parlaySummary.hasSgpCorrelation ? (
              <span className="pl-pill pl-pill--info">Mismo partido</span>
            ) : null}
            <div className="min-w-0">
              <p className="m-0 text-sm font-bold truncate">
                Prob. conjunta{" "}
                <span className="num">
                  {(parlaySummary.combinedProbability * 100).toFixed(1)} %
                </span>{" "}
                · Cuota{" "}
                <span className="num">
                  {formatOddsValue(parlaySummary.bookDecimal, oddsFormat)}
                </span>
              </p>
              <p
                className="m-0 text-xs"
                style={{ color: "var(--pl-text-muted)" }}
              >
                Momio justo:{" "}
                <span className="num">
                  {formatOddsValue(parlaySummary.fairDecimal, oddsFormat)}
                </span>{" "}
                · Retorno est.{" "}
                <span
                  className="num font-semibold"
                  style={{ color: "var(--pl-success)" }}
                >
                  {parlaySummary.projectedReturnUnits.toFixed(2)}u
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="pl-btn-glass text-xs"
              onClick={() => navigateTo("/app/parlays")}
            >
              Ver boleto
            </button>
            <button
              type="button"
              className="pl-btn-glass text-xs inline-flex items-center gap-1.5"
              onClick={() => {
                const gamesById = new Map(dataset.games.map((g) => [g.id, g]));
                const formattedLegs = parlaySummary.legs.map(({ pick }) => {
                  const gm = gamesById.get(pick.gameId);
                  const sport = gm ? gm.sport : sportForLeague(pick.league);
                  const fullLabel = normalizePickLabelWithUnit({
                    pickLabel: pick.label,
                    market: pick.market,
                    leagueLabel: pick.leagueLabel,
                    sport,
                  });
                  const matchName = gm
                    ? `${gm.home.shortName} vs ${gm.away.shortName}`
                    : pick.matchLabel;
                  return {
                    label: fullLabel,
                    matchLabel: `${matchName} · ${pick.kickoffLocal}`,
                    summaryLine: `${matchName}: ${fullLabel}`,
                    p: pick.p,
                    fairDecimal: pick.fairDecimal,
                    marketDecimal: pick.marketDecimal,
                    kickoffLocal: pick.kickoffLocal,
                    status: "pending" as const,
                  };
                });
                const uniqueLeagues = Array.from(
                  new Set(parlaySummary.legs.map((l) => l.pick.leagueLabel)),
                );
                openShareTicket({
                  kind: "parlay",
                  title:
                    parlaySummary.legs.length === 1
                      ? "Parlay · 1 selección"
                      : `Parlay · ${parlaySummary.legs.length} selecciones`,
                  subtitle: parlaySummary.hasSgpCorrelation
                    ? "Mismo partido · Ajuste por correlación"
                    : "Combinada calibrada · PitchLab",
                  leagueLabel: uniqueLeagues.length === 1 ? uniqueLeagues[0]! : "Multi-Liga",
                  pickLabel: formattedLegs.map((l) => l.summaryLine).join(" · "),
                  legs: formattedLegs.map((l) => ({
                    label: l.label,
                    matchLabel: l.matchLabel,
                    p: l.p,
                    fairDecimal: l.fairDecimal,
                    marketDecimal: l.marketDecimal,
                    kickoffLocal: l.kickoffLocal,
                    status: l.status,
                  })),
                  revealLegs: true,
                  settlementStatus: "pending",
                  probability: parlaySummary.combinedProbability,
                  fairDecimal: parlaySummary.fairDecimal,
                  marketDecimal: parlaySummary.bookDecimal,
                  units: parlaySummary.stakeUnits,
                  gameStatus: "NS",
                });
              }}
            >
              <MaestroIcon name="share" size={13} />
              Compartir
            </button>
            <button
              type="button"
              className="pl-btn-primary text-xs inline-flex items-center gap-1.5"
              disabled={parlaySummary.legs.length < 2}
              onClick={() => sealParlayToJournal()}
            >
              <MaestroIcon name="check" size={13} />
              Sellar {parlaySummary.stakeUnits.toFixed(1)}u
            </button>
            <button
              type="button"
              className="pl-btn-glass px-2.5 text-xs"
              aria-label="Vaciar boleto combinado"
              onClick={() => {
                if (parlaySummary.legs.length >= 2) {
                  setConfirmClearOpen(true);
                } else {
                  clearParlay();
                }
              }}
            >
              <MaestroIcon name="x" size={14} />
            </button>
          </div>
        </div>
      </aside>

      <ConfirmActionDialog
        open={confirmClearOpen}
        title={`¿Vaciar parlay de ${parlaySummary.legs.length} selecciones?`}
        description="Se quitarán todas las selecciones del boleto actual. Podrás deshacerlo durante unos segundos desde el aviso inferior."
        confirmLabel="Vaciar boleto"
        onConfirm={clearParlay}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </>
  );
}

