import type { LeagueId } from "./ids-pure";

export const DATA_FRESHNESS_THRESHOLDS_HOURS = {
  calendario: {
    warningHours: 24,
    staleHours: 30,
    matchdayPendingResultHours: 12,
  },
  bajas: {
    warningHours: 24,
    staleHours: 36,
  },
  momios: {
    warningHours: 18,
    staleHours: 36,
    appHardExpireHours: 72,
  },
  alineaciones: {
    warningHours: null,
    staleHours: null,
  },
} as const;

export const LINEUP_ENRICHMENT_FRESHNESS_HOURS = {
  warningHours: 168,
  staleHours: 504,
} as const;

export type DataHealthDataType = "calendario" | "bajas" | "momios" | "alineaciones";

export type DataHealthCellStatus =
  | "ok"
  | "warning"
  | "stale"
  | "error"
  | "disabled"
  | "pending_source";

export type DataWorkflowId = "odds-refresh" | "pre-mvp-snapshot";

export type DataWorkflowRunState =
  | "ok"
  | "degraded"
  | "failed"
  | "pending_credentials";

export interface DataHealthErrorInfo {
  message: string;
  failingSinceUtc: string;
  source?: string;
}

export interface DataHealthWorkflowStatus {
  workflowId: DataWorkflowId;
  label: string;
  workflowFile: string;
  status: DataWorkflowRunState;
  lastRunAtUtc: string | null;
  lastSuccessAtUtc: string | null;
  durationMs: number | null;
  cadenceLabel: string;
  lastError: DataHealthErrorInfo | null;
}

export interface LeagueDataTypeCell {
  dataType: DataHealthDataType;
  status: DataHealthCellStatus;
  updatedAtUtc: string | null;
  ageHours: number | null;
  maxHours: number | null;
  sourceLabel: string;
  recordsCount: number;
  note?: string;
  lastError: DataHealthErrorInfo | null;
}

export interface LeagueDataHealthRow {
  league: LeagueId;
  leagueLabel: string;
  cells: {
    calendario: LeagueDataTypeCell;
    bajas: LeagueDataTypeCell;
    momios: LeagueDataTypeCell;
    alineaciones: LeagueDataTypeCell;
  };
}

export type DataIncidentKind =
  | "workflow_failure"
  | "source_failure"
  | "validation_rejected"
  | "stale_data";

export interface DataHealthIncident {
  incidentKey: string;
  kind: DataIncidentKind;
  severity: "warning" | "critical";
  targetLabel: string;
  league?: LeagueId;
  dataType?: DataHealthDataType;
  workflowId?: DataWorkflowId;
  message: string;
  failingSinceUtc: string;
  lastSeenAtUtc: string;
  emailedAtUtc: string | null;
  occurrences: number;
}

export interface DataHealthTier2Summary {
  totalLeagues: number;
  healthyLeagues: number;
  hiddenLeagues: LeagueId[];
}

export interface DataHealthReport {
  schemaVersion: 1;
  generatedAtUtc: string;
  overallStatus: "ok" | "degraded" | "critical";
  thresholdsHours: {
    calendario: number;
    calendarioMatchday: number;
    bajas: number;
    momios: number;
    momiosHardExpire: number;
    alineaciones: number | null;
  };
  workflows: DataHealthWorkflowStatus[];
  leagues: LeagueDataHealthRow[];
  activeIncidents: DataHealthIncident[];
  tier2Summary?: DataHealthTier2Summary;
}

export interface AlertLedgerState {
  schemaVersion: 1;
  updatedAtUtc: string;
  openIncidents: Record<string, DataHealthIncident>;
}

export function computeDataAgeHours(
  updatedAtIso: string | null | undefined,
  nowMs: number = Date.now(),
): number | null {
  if (!updatedAtIso) return null;
  const ts = Date.parse(updatedAtIso);
  if (!Number.isFinite(ts)) return null;
  const diffHours = Math.max(0, (nowMs - ts) / 3_600_000);
  return Math.round(diffHours * 10) / 10;
}

export function evaluateFreshnessStatus(params: {
  ageHours: number | null;
  warningHours: number | null;
  staleHours: number | null;
  disabled?: boolean;
  pendingSource?: boolean;
  hasError?: boolean;
}): DataHealthCellStatus {
  if (params.disabled) return "disabled";
  if (params.hasError) return "error";
  if (params.pendingSource) return "pending_source";
  if (params.ageHours === null || params.staleHours === null) return "stale";
  if (params.ageHours > params.staleHours) return "stale";
  if (params.warningHours !== null && params.ageHours > params.warningHours) {
    return "warning";
  }
  return "ok";
}

export interface LineupEnrichmentCellInput {
  readonly observedAtUtc: string | null;
  readonly teamsCount: number;
  readonly supportsLineups: boolean;
  readonly nowMs: number;
  readonly offSeason?: boolean;
}

export function buildLineupEnrichmentCell(input: LineupEnrichmentCellInput): LeagueDataTypeCell {
  if (!input.supportsLineups) {
    return {
      dataType: "alineaciones",
      status: "disabled",
      updatedAtUtc: null,
      ageHours: null,
      maxHours: null,
      sourceLabel: "No aplica",
      recordsCount: 0,
      note: "XI probable disponible solo en fútbol",
      lastError: null,
    };
  }
  if (input.observedAtUtc === null || input.teamsCount <= 0) {
    return {
      dataType: "alineaciones",
      status: "pending_source",
      updatedAtUtc: null,
      ageHours: null,
      maxHours: LINEUP_ENRICHMENT_FRESHNESS_HOURS.staleHours,
      sourceLabel: "Sin plantillas publicadas",
      recordsCount: 0,
      note: "XI probable pendiente de primera hidratación de plantillas",
      lastError: null,
    };
  }
  const ageHours = computeDataAgeHours(input.observedAtUtc, input.nowMs);
  if (input.offSeason) {
    return {
      dataType: "alineaciones",
      status: "ok",
      updatedAtUtc: input.observedAtUtc,
      ageHours,
      maxHours: LINEUP_ENRICHMENT_FRESHNESS_HOURS.staleHours,
      sourceLabel: "Plantillas verificadas",
      recordsCount: input.teamsCount,
      note: `Fuera de temporada · ${input.teamsCount} plantillas verificadas`,
      lastError: null,
    };
  }
  return {
    dataType: "alineaciones",
    status: evaluateFreshnessStatus({
      ageHours,
      warningHours: LINEUP_ENRICHMENT_FRESHNESS_HOURS.warningHours,
      staleHours: LINEUP_ENRICHMENT_FRESHNESS_HOURS.staleHours,
    }),
    updatedAtUtc: input.observedAtUtc,
    ageHours,
    maxHours: LINEUP_ENRICHMENT_FRESHNESS_HOURS.staleHours,
    sourceLabel: "Plantillas verificadas",
    recordsCount: input.teamsCount,
    note: `XI probable desde ${input.teamsCount} plantillas`,
    lastError: null,
  };
}

export interface MarketLinesOddsInput {
  readonly updatedAtUtc: string | null;
  readonly linesCount: number;
}

export function readMarketLinesOddsInput(raw: unknown): MarketLinesOddsInput | null {
  if (typeof raw !== "object" || raw === null) return null;
  const updatedAt = "updatedAt" in raw && typeof raw.updatedAt === "string" ? raw.updatedAt : null;
  const lines = "lines" in raw && Array.isArray(raw.lines) ? raw.lines.length : 0;
  if (updatedAt === null || !Number.isFinite(Date.parse(updatedAt)) || !("lines" in raw) || !Array.isArray(raw.lines)) return null;
  return { updatedAtUtc: updatedAt, linesCount: lines };
}

export function readSquadsObservation(raw: unknown): {
  readonly observedAtUtc: string | null;
  readonly teamsCount: number;
} {
  if (typeof raw !== "object" || raw === null) return { observedAtUtc: null, teamsCount: 0 };
  const observedAt = "observedAt" in raw && typeof raw.observedAt === "string" ? raw.observedAt : null;
  const teams = "teams" in raw && Array.isArray(raw.teams) ? raw.teams.length : 0;
  return { observedAtUtc: observedAt, teamsCount: teams };
}

export interface DataHealthSummaryCounts {
  readonly okCells: number;
  readonly warningCells: number;
  readonly staleOrErrorCells: number;
  readonly disabledCells: number;
  readonly healthyLeagues: number;
  readonly totalLeagues: number;
}

export function summarizeDataHealthCells(
  leagues: readonly { league: LeagueId; cells: LeagueDataHealthRow["cells"] }[],
): DataHealthSummaryCounts {
  let okCells = 0;
  let warningCells = 0;
  let staleOrErrorCells = 0;
  let disabledCells = 0;
  let healthyLeagues = 0;

  for (const row of leagues) {
    const list = [
      row.cells.calendario,
      row.cells.bajas,
      row.cells.momios,
      row.cells.alineaciones,
    ];
    let rowHealthy = true;
    for (const c of list) {
      if (c.status === "disabled") {
        disabledCells += 1;
      } else if (c.status === "ok") {
        okCells += 1;
      } else if (c.status === "warning" || c.status === "pending_source") {
        warningCells += 1;
      } else {
        staleOrErrorCells += 1;
        rowHealthy = false;
      }
    }
    if (rowHealthy) healthyLeagues += 1;
  }

  return {
    okCells,
    warningCells,
    staleOrErrorCells,
    disabledCells,
    healthyLeagues,
    totalLeagues: leagues.length,
  };
}
