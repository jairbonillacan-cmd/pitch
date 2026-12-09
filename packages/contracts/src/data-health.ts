import { z } from "zod";
import { LeagueIdSchema } from "./ids";

export {
  DATA_FRESHNESS_THRESHOLDS_HOURS,
  LINEUP_ENRICHMENT_FRESHNESS_HOURS,
  buildLineupEnrichmentCell,
  computeDataAgeHours,
  evaluateFreshnessStatus,
  readMarketLinesOddsInput,
  readSquadsObservation,
  summarizeDataHealthCells,
  type AlertLedgerState,
  type DataHealthCellStatus,
  type DataHealthDataType,
  type DataHealthErrorInfo,
  type DataHealthIncident,
  type DataHealthReport,
  type DataHealthSummaryCounts,
  type DataHealthTier2Summary,
  type DataHealthWorkflowStatus,
  type DataIncidentKind,
  type DataWorkflowId,
  type DataWorkflowRunState,
  type LeagueDataHealthRow,
  type LeagueDataTypeCell,
  type LineupEnrichmentCellInput,
  type MarketLinesOddsInput,
} from "./data-health-pure";

export const DataHealthDataTypeSchema = z.enum([
  "calendario",
  "bajas",
  "momios",
  "alineaciones",
]);

export const DataHealthCellStatusSchema = z.enum([
  "ok",
  "warning",
  "stale",
  "error",
  "disabled",
  "pending_source",
]);

export const WorkflowIdSchema = z.enum(["odds-refresh", "pre-mvp-snapshot"]);

export const WorkflowRunStateSchema = z.enum([
  "ok",
  "degraded",
  "failed",
  "pending_credentials",
]);

export const DataHealthErrorInfoSchema = z.object({
  message: z.string().min(1),
  failingSinceUtc: z.string().min(10),
  source: z.string().optional(),
});

export const DataHealthWorkflowStatusSchema = z.object({
  workflowId: WorkflowIdSchema,
  label: z.string().min(1),
  workflowFile: z.string().min(1),
  status: WorkflowRunStateSchema,
  lastRunAtUtc: z.string().nullable(),
  lastSuccessAtUtc: z.string().nullable(),
  durationMs: z.number().nonnegative().nullable(),
  cadenceLabel: z.string().min(1),
  lastError: DataHealthErrorInfoSchema.nullable(),
});

export const LeagueDataTypeCellSchema = z.object({
  dataType: DataHealthDataTypeSchema,
  status: DataHealthCellStatusSchema,
  updatedAtUtc: z.string().nullable(),
  ageHours: z.number().nonnegative().nullable(),
  maxHours: z.number().positive().nullable(),
  sourceLabel: z.string().min(1),
  recordsCount: z.number().int().nonnegative(),
  note: z.string().optional(),
  lastError: DataHealthErrorInfoSchema.nullable(),
});

export const LeagueDataHealthRowSchema = z.object({
  league: LeagueIdSchema,
  leagueLabel: z.string().min(1),
  cells: z.object({
    calendario: LeagueDataTypeCellSchema,
    bajas: LeagueDataTypeCellSchema,
    momios: LeagueDataTypeCellSchema,
    alineaciones: LeagueDataTypeCellSchema,
  }),
});

export const DataIncidentKindSchema = z.enum([
  "workflow_failure",
  "source_failure",
  "validation_rejected",
  "stale_data",
]);

export const DataHealthIncidentSchema = z.object({
  incidentKey: z.string().min(3),
  kind: DataIncidentKindSchema,
  severity: z.enum(["warning", "critical"]),
  targetLabel: z.string().min(1),
  league: LeagueIdSchema.optional(),
  dataType: DataHealthDataTypeSchema.optional(),
  workflowId: WorkflowIdSchema.optional(),
  message: z.string().min(1),
  failingSinceUtc: z.string().min(10),
  lastSeenAtUtc: z.string().min(10),
  emailedAtUtc: z.string().nullable(),
  occurrences: z.number().int().positive(),
});

export const DataHealthTier2SummarySchema = z.object({
  totalLeagues: z.number().int().nonnegative(),
  healthyLeagues: z.number().int().nonnegative(),
  hiddenLeagues: z.array(LeagueIdSchema).max(64),
});

export const DataHealthReportSchema = z.object({
  schemaVersion: z.literal(1),
  generatedAtUtc: z.string().min(10),
  overallStatus: z.enum(["ok", "degraded", "critical"]),
  thresholdsHours: z.object({
    calendario: z.number().positive(),
    calendarioMatchday: z.number().positive(),
    bajas: z.number().positive(),
    momios: z.number().positive(),
    momiosHardExpire: z.number().positive(),
    alineaciones: z.number().positive().nullable(),
  }),
  workflows: z.array(DataHealthWorkflowStatusSchema),
  leagues: z.array(LeagueDataHealthRowSchema),
  activeIncidents: z.array(DataHealthIncidentSchema),
  tier2Summary: DataHealthTier2SummarySchema.optional(),
});

export const AlertLedgerStateSchema = z.object({
  schemaVersion: z.literal(1),
  updatedAtUtc: z.string().min(10),
  openIncidents: z.record(z.string(), DataHealthIncidentSchema),
});
