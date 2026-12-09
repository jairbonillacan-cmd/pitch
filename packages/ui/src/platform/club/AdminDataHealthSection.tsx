"use client";

import React, { useCallback, useId, useMemo, useState } from "react";
import {
  asLeagueId,
  computeDataAgeHours,
  DATA_FRESHNESS_THRESHOLDS_HOURS,
  formatOddsCaptureEs,
  isTier1League,
  summarizeDataHealthCells,
  type DataHealthCellStatus,
  type DataHealthReport,
  type DataWorkflowRunState,
  type LeagueDataHealthRow,
  type LeagueDataTypeCell,
} from "@pitchlab/contracts/client";
import {
  Button,
  SofascoreEmptyState,
  SofascoreFilterBar,
  SofascoreKpiStrip,
  SofascoreTabs,
  type SofascoreKpiItem,
  type SofascoreTabItem,
} from "../../components/ui/primitives";
import { LeagueBadge } from "../../sports";
import { MaestroIcon, type MaestroIconName } from "../components/MaestroPrimitives";
import type { PlatformDataset } from "../types";

type BadgeTone = "ok" | "warning" | "danger" | "info" | "muted";
type LeagueScopeTab = "tier1" | "alerts" | "all";

const TIER_FILTER_THRESHOLD = 15;
const ALL_LEAGUES_PAGE_SIZE = 20;

const CELL_STATUS_UI: Readonly<
  Record<DataHealthCellStatus, { label: string; icon: MaestroIconName; tone: BadgeTone }>
> = {
  ok: { label: "Al día", icon: "check", tone: "ok" },
  warning: { label: "Por vencer", icon: "activity", tone: "warning" },
  stale: { label: "Vencido", icon: "flame", tone: "danger" },
  error: { label: "Error", icon: "x", tone: "danger" },
  pending_source: { label: "Sin fuente activa", icon: "eye", tone: "info" },
  disabled: { label: "Apagado", icon: "lock", tone: "muted" },
};

const WORKFLOW_STATUS_UI: Readonly<
  Record<DataWorkflowRunState, { label: string; icon: MaestroIconName; tone: BadgeTone }>
> = {
  ok: { label: "En línea", icon: "check", tone: "ok" },
  degraded: { label: "Con avisos", icon: "eye", tone: "warning" },
  failed: { label: "Con error", icon: "x", tone: "danger" },
  pending_credentials: { label: "Esperando clave", icon: "lock", tone: "info" },
};

const OVERALL_UI: Readonly<
  Record<
    DataHealthReport["overallStatus"],
    { label: string; tone: "success" | "warning" | "danger"; icon: MaestroIconName }
  >
> = {
  ok: { label: "Ligas al día", tone: "success", icon: "check" },
  degraded: { label: "Revisión preventiva", tone: "warning", icon: "eye" },
  critical: { label: "Atención requerida", tone: "danger", icon: "flame" },
};

function formatDurationEs(durationMs: number | null): string {
  if (durationMs === null || !Number.isFinite(durationMs)) return "—";
  if (durationMs < 1000) return `${Math.round(durationMs)} ms`;
  return `${(durationMs / 1000).toFixed(1)} s`;
}

function rowHasAlert(row: LeagueDataHealthRow): boolean {
  const cells = [
    row.cells.calendario,
    row.cells.bajas,
    row.cells.momios,
    row.cells.alineaciones,
  ];
  return cells.some(
    (cell) =>
      cell.status === "stale" ||
      cell.status === "error" ||
      cell.status === "warning" ||
      cell.lastError !== null,
  );
}

function isLeagueScopeTab(value: string): value is LeagueScopeTab {
  return value === "tier1" || value === "alerts" || value === "all";
}

function buildFallbackReportFromDataset(dataset: PlatformDataset): DataHealthReport {
  const nowMs = Date.now();
  const snapAge = computeDataAgeHours(dataset.generatedAt, nowMs);

  const leagues: LeagueDataHealthRow[] = dataset.leagues.map((lg) => ({
    league: asLeagueId(lg.league),
    leagueLabel: lg.label,
    cells: {
      calendario: {
        dataType: "calendario",
        status:
          snapAge !== null && snapAge <= DATA_FRESHNESS_THRESHOLDS_HOURS.calendario.staleHours
            ? "ok"
            : "stale",
        updatedAtUtc: dataset.generatedAt,
        ageHours: snapAge,
        maxHours: DATA_FRESHNESS_THRESHOLDS_HOURS.calendario.staleHours,
        sourceLabel: "Ingesta de calendario PitchLab",
        recordsCount: lg.totalGames,
        note: lg.roundLabel,
        lastError: null,
      },
      bajas: {
        dataType: "bajas",
        status: lg.league === "nfl" ? "ok" : "pending_source",
        updatedAtUtc: dataset.generatedAt,
        ageHours: snapAge,
        maxHours: DATA_FRESHNESS_THRESHOLDS_HOURS.bajas.staleHours,
        sourceLabel:
          lg.league === "nfl"
            ? "Reporte semanal de disponibilidad"
            : "Monitor de disponibilidad PitchLab",
        recordsCount: 0,
        note:
          lg.league === "nfl"
            ? "Reporte oficial semanal"
            : "Sin parte médico público abierto",
        lastError: null,
      },
      momios: {
        dataType: "momios",
        status: "pending_source",
        updatedAtUtc: null,
        ageHours: null,
        maxHours: DATA_FRESHNESS_THRESHOLDS_HOURS.momios.staleHours,
        sourceLabel: "Flujo de mercado PitchLab",
        recordsCount: 0,
        note: "Configura las credenciales del flujo de mercado en el servidor",
        lastError: null,
      },
      alineaciones: {
        dataType: "alineaciones",
        status: "disabled",
        updatedAtUtc: null,
        ageHours: null,
        maxHours: DATA_FRESHNESS_THRESHOLDS_HOURS.alineaciones.staleHours,
        sourceLabel: "Apagado (sin fuente verificada)",
        recordsCount: 0,
        note: "Ranura preparada · apagada hasta verificar fuente oficial",
        lastError: null,
      },
    },
  }));

  return {
    schemaVersion: 1,
    generatedAtUtc: dataset.generatedAt,
    overallStatus: "degraded",
    thresholdsHours: {
      calendario: DATA_FRESHNESS_THRESHOLDS_HOURS.calendario.staleHours,
      calendarioMatchday:
        DATA_FRESHNESS_THRESHOLDS_HOURS.calendario.matchdayPendingResultHours,
      bajas: DATA_FRESHNESS_THRESHOLDS_HOURS.bajas.staleHours,
      momios: DATA_FRESHNESS_THRESHOLDS_HOURS.momios.staleHours,
      momiosHardExpire: DATA_FRESHNESS_THRESHOLDS_HOURS.momios.appHardExpireHours,
      alineaciones: DATA_FRESHNESS_THRESHOLDS_HOURS.alineaciones.staleHours,
    },
    workflows: [
      {
        workflowId: "odds-refresh",
        label: "Actualización continua de momios",
        workflowFile: ".github/workflows/odds-refresh.yml",
        status: "pending_credentials",
        lastRunAtUtc: dataset.generatedAt,
        lastSuccessAtUtc: dataset.generatedAt,
        durationMs: 480,
        cadenceLabel:
          "Multi-régimen: cada 90–120 min en jornada y pre-partido · 3×/día entre semana",
        lastError: null,
      },
      {
        workflowId: "pre-mvp-snapshot",
        label: "Calendario, resultados y bajas",
        workflowFile: ".github/workflows/pre-mvp-snapshot.yml",
        status: "ok",
        lastRunAtUtc: dataset.generatedAt,
        lastSuccessAtUtc: dataset.generatedAt,
        durationMs: 1750,
        cadenceLabel: "Diario 11:00 UTC + 4 cortes extra en días de partido",
        lastError: null,
      },
    ],
    leagues,
    activeIncidents: [],
  };
}

function DataTypeCellView({ cell }: { cell: LeagueDataTypeCell }): React.JSX.Element {
  const ui = CELL_STATUS_UI[cell.status];
  return (
    <div className="pl-dh-cell-stack" data-cell-status={cell.status}>
      <span
        className="pl-dh-status-badge"
        data-tone={ui.tone === "muted" ? undefined : ui.tone}
      >
        <MaestroIcon name={ui.icon} size={11} />
        <span>{ui.label}</span>
      </span>

      {cell.status === "disabled" ? (
        <span className="pl-dh-cell-meta">
          {cell.note ?? "Apagado hasta contar con fuente oficial verificada."}
        </span>
      ) : (
        <>
          <span className="pl-dh-cell-primary num">
            {cell.updatedAtUtc ? (
              <time dateTime={cell.updatedAtUtc}>
                {formatOddsCaptureEs(cell.updatedAtUtc)}
              </time>
            ) : (
              "Sin captura"
            )}
          </span>

          <span className="pl-dh-cell-meta num">
            {cell.ageHours !== null && cell.maxHours !== null
              ? `Hace ${cell.ageHours.toFixed(1)} h · máx. ${cell.maxHours} h`
              : cell.maxHours !== null
                ? `Umbral máx. ${cell.maxHours} h`
                : cell.sourceLabel}
          </span>

          <span className="pl-dh-cell-meta num">
            {cell.sourceLabel}
            {cell.recordsCount > 0 ? ` · ${cell.recordsCount} reg.` : ""}
          </span>

          {cell.note ? <span className="pl-dh-cell-meta">{cell.note}</span> : null}
        </>
      )}

      {cell.lastError ? (
        <span className="pl-dh-cell-err num">
          Error desde{" "}
          <time dateTime={cell.lastError.failingSinceUtc}>
            {formatOddsCaptureEs(cell.lastError.failingSinceUtc)}
          </time>
          : {cell.lastError.message}
        </span>
      ) : null}
    </div>
  );
}

export interface AdminDataHealthSectionProps {
  readonly dataset: PlatformDataset;
  readonly initialReport?: DataHealthReport | null;
  readonly storyReport?: DataHealthReport | null;
  readonly enableLiveFetch?: boolean;
}

export function AdminDataHealthSection({
  dataset,
  initialReport = null,
  storyReport = null,
  enableLiveFetch = false,
}: AdminDataHealthSectionProps): React.JSX.Element {
  const headingId = useId();
  const captionId = useId();

  const fallbackReport = useMemo(
    () => buildFallbackReportFromDataset(dataset),
    [dataset],
  );

  const [fetchedReport, setFetchedReport] = useState<DataHealthReport | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [leagueScope, setLeagueScope] = useState<LeagueScopeTab>("tier1");
  const [leagueSearch, setLeagueSearch] = useState<string>("");
  const [visibleLimit, setVisibleLimit] = useState<number>(ALL_LEAGUES_PAGE_SIZE);

  const report = storyReport ?? fetchedReport ?? initialReport ?? fallbackReport;
  const counts = useMemo(
    () => summarizeDataHealthCells(report.leagues),
    [report.leagues],
  );
  const overall = OVERALL_UI[report.overallStatus];
  const hasCriticalIncident = report.activeIncidents.some(
    (inc) => inc.severity === "critical",
  );

  const tier1Leagues = useMemo(
    () => report.leagues.filter((row) => isTier1League(row.league)),
    [report.leagues],
  );
  const alertLeagues = useMemo(
    () => report.leagues.filter(rowHasAlert),
    [report.leagues],
  );
  const useScopedFilter = report.leagues.length > TIER_FILTER_THRESHOLD;

  const scopeTabs = useMemo<readonly SofascoreTabItem[]>(
    () => [
      { id: "tier1", label: "Tier 1", count: tier1Leagues.length },
      { id: "alerts", label: "Con alertas", count: alertLeagues.length },
      { id: "all", label: "Todas", count: report.leagues.length },
    ],
    [alertLeagues.length, report.leagues.length, tier1Leagues.length],
  );

  const filteredLeagues = useMemo(() => {
    const base = !useScopedFilter
      ? report.leagues
      : leagueScope === "tier1"
        ? tier1Leagues.length > 0
          ? tier1Leagues
          : report.leagues
        : leagueScope === "alerts"
          ? alertLeagues
          : report.leagues;

    const q = leagueSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (row) =>
        row.leagueLabel.toLowerCase().includes(q) ||
        row.league.toLowerCase().includes(q),
    );
  }, [alertLeagues, leagueScope, leagueSearch, report.leagues, tier1Leagues, useScopedFilter]);

  const displayedLeagues = useMemo(() => {
    if (!useScopedFilter || leagueScope === "tier1") {
      return filteredLeagues;
    }
    return filteredLeagues.slice(0, visibleLimit);
  }, [filteredLeagues, leagueScope, useScopedFilter, visibleLimit]);

  const hasMoreLeagues = displayedLeagues.length < filteredLeagues.length;

  const kpiItems = useMemo<readonly SofascoreKpiItem[]>(
    () => [
      {
        id: "cells-ok",
        label: "Celdas al día",
        value: counts.okCells.toLocaleString("es-MX"),
        tone: "positive",
      },
      {
        id: "cells-warn",
        label: "Por vencer",
        value: counts.warningCells.toLocaleString("es-MX"),
        tone: counts.warningCells > 0 ? "brand" : "default",
      },
      {
        id: "cells-err",
        label: "Vencidos / Error",
        value: counts.staleOrErrorCells.toLocaleString("es-MX"),
        tone: counts.staleOrErrorCells > 0 ? "negative" : "positive",
      },
      {
        id: "leagues-total",
        label: "Ligas monitoreadas",
        value: report.leagues.length.toLocaleString("es-MX"),
        delta: tier1Leagues.length > 0 ? `${tier1Leagues.length} Tier 1` : undefined,
      },
    ],
    [
      counts.okCells,
      counts.staleOrErrorCells,
      counts.warningCells,
      report.leagues.length,
      tier1Leagues.length,
    ],
  );

  const handleRefresh = useCallback(async () => {
    if (storyReport || refreshing) return;
    setRefreshing(true);
    setRefreshError(null);
    try {
      const res = await fetch("/api/admin/data-health", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) {
        setRefreshError("No se pudo actualizar el estado de salud de datos.");
        return;
      }
      const next = (await res.json()) as DataHealthReport;
      setFetchedReport(next);
    } catch (err) {
      void err;
      setRefreshError("Error de red al consultar /api/admin/data-health.");
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, storyReport]);

  return (
    <section
      className="pl-dh-panel"
      aria-labelledby={headingId}
      data-data-health-panel=""
      data-overall-status={report.overallStatus}
    >
      <header className="pl-dh-header">
        <div className="pl-dh-title-wrap">
          <span className="pl-dh-eyebrow">
            Operación continua · Validación previa y alertas
          </span>
          <h2 id={headingId} className="pl-dh-heading">
            Salud de datos
          </h2>
          <p className="pl-dh-subtitle">
            Última captura verificada por liga y tipo de dato, estado de los workflows de GitHub
            Actions y avisos únicos por Resend sin repetir el mismo incidente.
          </p>
        </div>

        <div className="pl-dh-header-actions">
          <span className="pl-dh-overall-badge num" data-tone={overall.tone} aria-live="polite">
            <MaestroIcon name={overall.icon} size={13} />
            <span>
              {overall.label} · {counts.okCells} al día
              {counts.staleOrErrorCells > 0
                ? ` · ${counts.staleOrErrorCells} vencidos/error`
                : ""}
            </span>
          </span>

          {enableLiveFetch && !storyReport ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={refreshing}
              onClick={() => void handleRefresh()}
            >
              <MaestroIcon name="activity" size={14} />
              <span>{refreshing ? "Actualizando…" : "Actualizar estado"}</span>
            </Button>
          ) : null}
        </div>
      </header>

      {refreshError ? (
        <p className="pl-dh-alert-text" role="alert">
          {refreshError}
        </p>
      ) : null}

      <SofascoreKpiStrip items={kpiItems} />

      <ul className="pl-dh-thresholds num" aria-label="Umbrales máximos de frescura por tipo de dato">
        <li className="pl-dh-threshold-chip">
          <span>Calendario y resultados</span>
          <strong>
            máx. {report.thresholdsHours.calendario} h ({report.thresholdsHours.calendarioMatchday} h en jornada)
          </strong>
        </li>
        <li className="pl-dh-threshold-chip">
          <span>Bajas y lesiones</span>
          <strong>máx. {report.thresholdsHours.bajas} h</strong>
        </li>
        <li className="pl-dh-threshold-chip">
          <span>Momios</span>
          <strong>
            alerta {report.thresholdsHours.momios} h · caducan {report.thresholdsHours.momiosHardExpire} h
          </strong>
        </li>
        <li className="pl-dh-threshold-chip">
          <span>XI probable</span>
          <strong>
            {report.thresholdsHours.alineaciones !== null
              ? `plantillas máx. ${report.thresholdsHours.alineaciones} h`
              : "Apagadas (sin fuente verificada)"}
          </strong>
        </li>
        {report.tier2Summary ? (
          <li className="pl-dh-threshold-chip" data-tier2-summary="">
            <span>Tier 2 visibles</span>
            <strong>
              {report.tier2Summary.healthyLeagues} de {report.tier2Summary.totalLeagues} saludables
            </strong>
          </li>
        ) : null}
      </ul>

      <div className="pl-dh-workflows-wrap">
        <div className="pl-dh-workflows-grid">
          {report.workflows.map((wf) => {
            const wfUi = WORKFLOW_STATUS_UI[wf.status];
            return (
              <article
                key={wf.workflowId}
                className="pl-dh-wf-card"
                data-workflow-card={wf.workflowId}
                data-workflow-status={wf.status}
              >
                <div className="pl-dh-wf-head">
                  <div className="pl-dh-wf-title-block">
                    <h3 className="pl-dh-wf-title">{wf.label}</h3>
                    <span className="pl-dh-wf-file num">{wf.workflowFile}</span>
                  </div>
                  <span className="pl-dh-status-badge" data-tone={wfUi.tone}>
                    <MaestroIcon name={wfUi.icon} size={11} />
                    <span>{wfUi.label}</span>
                  </span>
                </div>

                <p className="pl-dh-wf-cadence">{wf.cadenceLabel}</p>

                <div className="pl-dh-wf-meta num">
                  <span>
                    Última corrida:{" "}
                    <strong>
                      {wf.lastRunAtUtc ? (
                        <time dateTime={wf.lastRunAtUtc}>
                          {formatOddsCaptureEs(wf.lastRunAtUtc)}
                        </time>
                      ) : (
                        "Sin registro"
                      )}
                    </strong>
                  </span>
                  <span>
                    Duración: <strong>{formatDurationEs(wf.durationMs)}</strong>
                  </span>
                </div>

                {wf.lastError ? (
                  <div className="pl-dh-wf-error num" role="status">
                    <strong>Último error:</strong> {wf.lastError.message} · desde{" "}
                    <time dateTime={wf.lastError.failingSinceUtc}>
                      {formatOddsCaptureEs(wf.lastError.failingSinceUtc)}
                    </time>
                  </div>
                ) : (
                  <span className="pl-dh-cell-meta">
                    Sin errores en la última ejecución.
                  </span>
                )}
              </article>
            );
          })}
        </div>
      </div>

      {report.activeIncidents.length > 0 ? (
        <div
          className="pl-dh-incidents"
          data-severity={hasCriticalIncident ? "critical" : "warning"}
          data-active-incidents={report.activeIncidents.length}
        >
          <div className="pl-dh-incidents-head">
            <strong>
              {report.activeIncidents.length}{" "}
              {report.activeIncidents.length === 1
                ? "incidencia activa"
                : "incidencias activas"}
            </strong>
            <span className="pl-dh-cell-meta">
              Resend (PITCHLAB_ADMIN_EMAILS): un solo correo por incidente hasta que se recupere
            </span>
          </div>
          <ul className="pl-dh-incidents-list">
            {report.activeIncidents.slice(0, 8).map((inc) => (
              <li key={inc.incidentKey} className="pl-dh-incident-item num">
                <div>
                  <strong>{inc.targetLabel}:</strong> {inc.message}
                </div>
                <span className="pl-dh-cell-meta">
                  Desde{" "}
                  <time dateTime={inc.failingSinceUtc}>
                    {formatOddsCaptureEs(inc.failingSinceUtc)}
                  </time>
                  {inc.emailedAtUtc ? " · aviso enviado" : " · registrado sin reenviar"}
                  {inc.occurrences > 1 ? ` (${inc.occurrences}×)` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="pl-dh-muted-text">
          Sin incidencias abiertas · Los avisos a <code>PITCHLAB_ADMIN_EMAILS</code> por Resend
          están armados y solo se disparan cuando algo falla o supera su umbral.
        </p>
      )}

      {useScopedFilter ? (
        <SofascoreFilterBar
          searchValue={leagueSearch}
          onSearchChange={(next) => {
            setLeagueSearch(next);
            setVisibleLimit(ALL_LEAGUES_PAGE_SIZE);
          }}
          searchPlaceholder="Buscar liga (ej. Liga MX, NFL, Premier)…"
          resultCount={filteredLeagues.length}
        >
          <SofascoreTabs
            items={scopeTabs}
            value={leagueScope}
            onChange={(next) => {
              if (isLeagueScopeTab(next)) {
                setLeagueScope(next);
                setVisibleLimit(ALL_LEAGUES_PAGE_SIZE);
              }
            }}
            variant="segmented"
            ariaLabel="Filtrar ligas en matriz de salud de datos"
          />
        </SofascoreFilterBar>
      ) : null}

      {displayedLeagues.length === 0 ? (
        <SofascoreEmptyState
          title="Sin ligas en este filtro"
          description="Ajusta la búsqueda o cambia a Tier 1 / Todas para ver la matriz completa."
          actionLabel="Ver Tier 1"
          onAction={() => {
            setLeagueScope("tier1");
            setLeagueSearch("");
          }}
        />
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby={captionId}
          className="pl-dh-matrix-wrap"
        >
          <table className="pl-dh-table">
            <caption id={captionId} className="sr-only">
              Estado de actualización por liga y tipo de dato (calendario, bajas, momios y alineaciones)
            </caption>
            <thead>
              <tr>
                <th scope="col">Liga</th>
                <th scope="col">Calendario y resultados</th>
                <th scope="col">Bajas y lesiones</th>
                <th scope="col">Momios (&lt; 72 h)</th>
                <th scope="col">XI probable</th>
              </tr>
            </thead>
            <tbody>
              {displayedLeagues.map((row) => (
                <tr key={row.league} data-league-health-row={row.league}>
                  <th scope="row">
                    <span className="pl-dh-league-cell">
                      <LeagueBadge league={row.league} label={row.leagueLabel} size={18} />
                      <span>{row.leagueLabel}</span>
                    </span>
                  </th>
                  <td>
                    <DataTypeCellView cell={row.cells.calendario} />
                  </td>
                  <td>
                    <DataTypeCellView cell={row.cells.bajas} />
                  </td>
                  <td>
                    <DataTypeCellView cell={row.cells.momios} />
                  </td>
                  <td>
                    <DataTypeCellView cell={row.cells.alineaciones} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasMoreLeagues ? (
        <div className="pl-dh-load-more">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setVisibleLimit((prev) => prev + ALL_LEAGUES_PAGE_SIZE)}
          >
            Mostrar más ligas ({filteredLeagues.length - displayedLeagues.length} restantes)
          </Button>
        </div>
      ) : null}
    </section>
  );
}
