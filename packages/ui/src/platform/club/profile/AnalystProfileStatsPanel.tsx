"use client";

import React, { useMemo } from "react";
import type { LeagueId } from "@pitchlab/contracts";
import { SofascoreCard, SofascoreEmptyState } from "../../../components/ui/primitives";
import { LeagueBadge } from "../../../sports-badges";
import {
  calibrationBuckets,
  formatUnits,
  hitRateByLeague,
  monthlyNetUnits,
} from "../../profile-stats";
import type {
  CurvePoint,
  PublicRecordPayload,
  PublicRecordView,
  RateRow,
} from "../../record-stats";
import type { JournalEntry } from "../../types";

const STATS_MIN_SETTLED = 10;
const PARLAY_ORIGIN: JournalEntry["origin"] = "Parlay Combinado";

const LEAGUE_IDS_BY_LABEL: Readonly<Record<string, LeagueId>> = {
  NFL: "nfl" as LeagueId,
  NBA: "nba" as LeagueId,
  NHL: "nhl" as LeagueId,
  MLB: "mlb" as LeagueId,
  "Liga MX": "liga-mx" as LeagueId,
  "Premier League": "premier-league" as LeagueId,
  Premier: "premier-league" as LeagueId,
  LaLiga: "laliga" as LeagueId,
  Bundesliga: "bundesliga" as LeagueId,
  "Serie A": "serie-a" as LeagueId,
  "Ligue 1": "ligue-1" as LeagueId,
};

export interface StatsPanelProps {
  entries: readonly JournalEntry[];
  today: Date;
}

export function StatsPanel({ entries, today }: StatsPanelProps): React.JSX.Element {
  const settled = entries.filter((e) => e.status !== "pending").length;
  const months = useMemo(() => monthlyNetUnits(entries, 6, today), [entries, today]);
  const leagues = useMemo(
    () => hitRateByLeague(entries.filter((e) => e.origin !== PARLAY_ORIGIN)),
    [entries],
  );
  const calib = useMemo(
    () => calibrationBuckets(entries.filter((e) => e.origin !== PARLAY_ORIGIN)),
    [entries],
  );

  if (settled < STATS_MIN_SETTLED) {
    return (
      <SofascoreEmptyState title="Las estadísticas aparecen con 10 picks cerrados" />
    );
  }

  const total = months.reduce((s, m) => s + m.net, 0);
  const maxAbs = Math.max(0.1, ...months.map((m) => Math.abs(m.net)));
  const posMax = Math.max(0, ...months.map((m) => m.net));
  const negMax = Math.max(0, ...months.map((m) => -m.net));
  const posArea = 128;
  const negArea = negMax > 0 ? Math.max(32, Math.round((negMax / maxAbs) * posArea)) : 24;

  return (
    <div className="pl-prof-stats">
      <SofascoreCard
        id="pl-prof-stat-month"
        title="Saldo por mes"
        meta={
          <span>
            Últimos 6 meses ·{" "}
            <strong className={total >= 0 ? "pl-prof-pos" : "pl-prof-neg"}>
              {formatUnits(total)}
            </strong>
          </span>
        }
      >
        <div className="pl-prof-bars" aria-hidden="true">
          {months.map((m) => {
            const posH =
              m.net > 0 ? Math.max(3, Math.round((m.net / maxAbs) * (posArea - 22))) : 0;
            const negH =
              m.net < 0 ? Math.max(3, Math.round((-m.net / maxAbs) * (posArea - 22))) : 0;
            return (
              <div
                key={m.month}
                className="pl-prof-bar"
                title={`${m.label}: ${formatUnits(m.net)}`}
              >
                <div className="pl-prof-bar-pos" style={{ height: posArea }}>
                  {m.net > 0 ? (
                    <span className="pl-prof-bar-label num">{formatUnits(m.net)}</span>
                  ) : null}
                  <div className="pl-prof-bar-fill pl-prof-bar-fill--pos" style={{ height: posH }} />
                </div>
                <div className="pl-prof-bar-base" />
                <div
                  className="pl-prof-bar-neg"
                  style={{ height: posMax === 0 && negMax === 0 ? 24 : negArea }}
                >
                  <div className="pl-prof-bar-fill pl-prof-bar-fill--neg" style={{ height: negH }} />
                  {m.net < 0 ? (
                    <span className="pl-prof-bar-label num">{formatUnits(m.net)}</span>
                  ) : null}
                  {m.net === 0 ? (
                    <span className="pl-prof-bar-label pl-prof-muted num">0.0u</span>
                  ) : null}
                </div>
                <span className="pl-prof-bar-month">{m.label}</span>
              </div>
            );
          })}
        </div>
        <table className="sr-only">
          <caption>Saldo por mes, últimos 6 meses</caption>
          <thead>
            <tr>
              <th scope="col">Mes</th>
              <th scope="col">Saldo</th>
              <th scope="col">Picks cerrados</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <th scope="row">{m.label}</th>
                <td>{formatUnits(m.net)}</td>
                <td>{m.settled}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </SofascoreCard>

      <div className="pl-prof-two">
        <SofascoreCard id="pl-prof-stat-league" title="Cumplidos por liga">
          <ul className="pl-prof-hbars">
            {leagues.map((l) => {
              const id = LEAGUE_IDS_BY_LABEL[l.leagueLabel];
              return (
                <li key={l.leagueLabel}>
                  <div className="pl-prof-hbar-head num">
                    <span className="pl-prof-hbar-name">
                      {id ? <LeagueBadge league={id} size={18} /> : null}
                      {l.leagueLabel}
                    </span>
                    <span>
                      <strong>{l.pct} %</strong>{" "}
                      <span className="pl-prof-muted">
                        · {l.won} de {l.settled}
                      </span>
                    </span>
                  </div>
                  <div className="pl-prof-track" aria-hidden="true">
                    <div className="pl-prof-track-fill" style={{ width: `${l.pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </SofascoreCard>

        <SofascoreCard
          id="pl-prof-stat-calib"
          title="Cuando dijo X %, ¿se cumplió?"
          meta="Calibración"
        >
          <p className="pl-prof-card-meta">Probabilidad del pick contra lo que pasó.</p>
          {calib.length === 0 ? (
            <p className="pl-prof-empty-line">Aún no hay 5 picks cerrados en ningún rango.</p>
          ) : (
            <ul className="pl-prof-hbars">
              {calib.map((c) => (
                <li key={c.range}>
                  <div className="pl-prof-hbar-head num">
                    <span className="pl-prof-hbar-name">Picks de {c.range}</span>
                    <span>
                      <strong>{c.realPct} %</strong>{" "}
                      <span className="pl-prof-muted">
                        · {c.won} de {c.settled}
                      </span>
                    </span>
                  </div>
                  <div className="pl-prof-track pl-prof-track--calib" aria-hidden="true">
                    <div className="pl-prof-track-fill" style={{ width: `${c.realPct}%` }} />
                    <div
                      className="pl-prof-track-mark"
                      style={{ left: `${c.expectedMidPct}%` }}
                      title="Esperado"
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="pl-prof-card-note">
            La raya marca lo esperado (punto medio del rango).
          </p>
        </SofascoreCard>
      </div>
    </div>
  );
}

export interface SharedStatsPanelProps {
  handle: string;
  publicRecord: PublicRecordPayload | null | undefined;
  BalanceCurveFigure: React.ComponentType<{ curve: readonly CurvePoint[] }>;
  RateBreakdownList: React.ComponentType<{ rows: readonly RateRow[]; showNetUnits?: boolean }>;
  formatSignedUnits: (u: number) => string;
}

export function SharedStatsPanel({
  handle,
  publicRecord,
  BalanceCurveFigure,
  RateBreakdownList,
  formatSignedUnits,
}: SharedStatsPanelProps): React.JSX.Element {
  if (publicRecord === undefined) {
    return (
      <div
        className="pl-skel-card rounded-2xl p-4 space-y-3"
        role="status"
        aria-busy="true"
        aria-label="Cargando estadísticas"
      >
        <span className="sr-only">Cargando estadísticas</span>
        <span className="pl-skel-bar h-4 w-44 rounded" />
        <span className="pl-skel-bar h-28 w-full rounded-xl" />
        <div className="grid grid-cols-2 gap-2.5">
          <span className="pl-skel-bar h-12 rounded-xl" />
          <span className="pl-skel-bar h-12 rounded-xl" />
        </div>
      </div>
    );
  }
  if (!publicRecord || publicRecord.hidden) {
    return <SofascoreEmptyState title={`@${handle} mantiene sus estadísticas en privado.`} />;
  }
  if (publicRecord.settled === 0) {
    return (
      <SofascoreEmptyState title="Todavía no hay picks cerrados para calcular estadísticas" />
    );
  }
  const view: PublicRecordView = publicRecord.view;
  const hasCurve = Boolean(view.curve && view.curve.length > 0);
  const hasMonths = Boolean(view.months && (view.months.best || view.months.worst));
  const hasLeagues = Boolean(view.byLeague && view.byLeague.length > 0);
  const hasMarkets = Boolean(view.byMarket && view.byMarket.length > 0);

  if (!hasCurve && !hasMonths && !hasLeagues && !hasMarkets) {
    return (
      <SofascoreEmptyState
        title={`@${handle} mantiene oculto el desglose detallado de estadísticas.`}
      />
    );
  }

  return (
    <div className="pl-rec-stack">
      {hasCurve && view.curve ? (
        <SofascoreCard title="Curva de saldo (unidades)">
          <BalanceCurveFigure curve={view.curve} />
        </SofascoreCard>
      ) : null}

      {hasMonths && view.months ? (
        <SofascoreCard title="Mejor y peor mes">
          <div className="pl-rec-metric-pair num">
            {view.months.best ? (
              <div className="pl-rec-pub-stat">
                <span className="pl-rec-pub-dt">Mejor mes</span>
                <strong className="pl-rec-pub-dd pl-rec-pos">
                  {formatSignedUnits(view.months.best.netUnits)}
                </strong>
                <span className="pl-rec-pub-sub">{view.months.best.label}</span>
              </div>
            ) : null}
            {view.months.worst ? (
              <div className="pl-rec-pub-stat">
                <span className="pl-rec-pub-dt">Peor mes</span>
                <strong
                  className={`pl-rec-pub-dd ${view.months.worst.netUnits >= 0 ? "pl-rec-pos" : "pl-rec-neg"}`}
                >
                  {formatSignedUnits(view.months.worst.netUnits)}
                </strong>
                <span className="pl-rec-pub-sub">{view.months.worst.label}</span>
              </div>
            ) : null}
          </div>
        </SofascoreCard>
      ) : null}

      {hasLeagues || hasMarkets ? (
        <div className="pl-prof-two">
          {hasLeagues && view.byLeague ? (
            <SofascoreCard title="Acierto por liga">
              <RateBreakdownList rows={view.byLeague} showNetUnits={view.netUnits !== null} />
            </SofascoreCard>
          ) : null}
          {hasMarkets && view.byMarket ? (
            <SofascoreCard title="Acierto por mercado">
              <RateBreakdownList rows={view.byMarket} showNetUnits={view.netUnits !== null} />
            </SofascoreCard>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
