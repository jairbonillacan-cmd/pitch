export type DataQualityFlag = "ok" | "fallback_motor_a" | "invalid_features" | "low_coverage";

export type ValueStatus = "no_market" | "disabled_segment" | "active";

export interface FeatureCoverage {
  readonly present: number;
  readonly total: number;
  readonly ratio: number;
}

export interface MarketQuoteSourceMeta {
  readonly book: string;
  readonly tsCaptured: string;
  readonly odds: readonly number[];
  readonly overround: number;
}

export type Sport = "football" | "nfl" | "nhl" | "mlb" | "nba" | "ncaaf";

export type PredictionMode = "market_only" | "hybrid" | "motor_a_only";

export interface Prediction {
  pHome: number;

  pDraw: number;
  pAway: number;
  modelId: string;

  modelName: string;
  modelVersion: string;
  generatedAt: string;
  dataQualityFlag: DataQualityFlag;
  sport: Sport;

  marketMethod?: string;

  modelMarketDivergence?: readonly [number, number, number];

  expectedEdge?: readonly [number, number, number];

  kellyFraction?: readonly [number, number, number];

  uncertaintyGatePassed?: boolean;

  hybridAlpha?: number;

  featureCoverage?: FeatureCoverage;

  valueStatus?: ValueStatus;

  market?: MarketQuoteSourceMeta | null;

  segmentKey?: string;

  segmentEnabled?: boolean;
}

export interface ModelMetadata {
  trained_on: string;
  n_matches: number;
  seasons: readonly string[];
  target: string;
  train_log_loss: number;
  notes: string;
}

export interface ProspectiveAvailabilityPriorConfig {
  enabled: boolean;
  schema_version?: string;
  clip_abs: number;
  weights: {
    missing_market_value_diff: number;
    shrunk_log_squad_value_ratio: number;
    effective_absences_diff: number;
  };
  bounds: {
    missing_market_value_ratio_max: number;
    log_squad_value_ratio_clip: number;
    max_effective_absences_per_team: number;
    effective_absences_diff_clip: number;
  };
  absence_weights: {
    rotowire_injured_out: number;
    transfermarkt_injured_with_rotowire: number;
    transfermarkt_injured_without_rotowire: number;
    suspended_players: number;
  };
  logit_shift?: {
    home_multiplier: number;
    draw_multiplier: number;
    away_multiplier: number;
    description?: string;
  };
}

export interface TeamAvailabilityContext {
  missing_market_value_ratio?: number | null;
  value_ratio_vs_league_median?: number | null;
  rotowire_injured_out_count?: number | null;
  injured_players_count?: number | null;
  suspended_players_count?: number | null;
}

export interface LineupAvailabilityDeltaResult {
  lineup_availability_delta: number;
  missing_value_term: number;
  squad_value_term: number;
  starter_absence_term: number;
  home_missing_market_value_ratio: number;
  away_missing_market_value_ratio: number;
  home_effective_absences: number;
  away_effective_absences: number;
}

export interface ModelArtifact {
  type: string;
  codename?: string;
  version: string;
  created_at: string;
  seed: number;
  regularization_C?: number;
  features: readonly string[];
  n_features_base: number;
  div_levels: readonly string[];
  imputer: {
    strategy: string;
    statistics: readonly number[];
  };
  scaler: {
    mean: readonly number[];
    scale: readonly number[];
  };
  coef: ReadonlyArray<readonly number[]>;
  intercept: readonly number[];
  classes: readonly number[];
  prospective_availability_prior?: ProspectiveAvailabilityPriorConfig;
  metadata: ModelMetadata;
  dataset_sha256?: string;
}

export interface SnapshotRow {
  div?: string;
  season?: string;
  match_date?: string;
  features: readonly (number | null)[];
  div_onehot: readonly number[];

  probs_python?: readonly number[];
}

export interface SnapshotFile {
  generated_at: string;
  n: number;
  rows: Record<string, SnapshotRow>;
}

export interface BaseRates {
  pHome: number;
  pDraw: number;
  pAway: number;
}

export interface NFLModelMetadata {
  source: string;
  n_matches: number;
  seasons: readonly number[];
  train_log_loss: number;
  tie_rate: number;
  notes: string;
}

export interface NFLModelArtifact {
  sport: "nfl";
  type: string;
  codename?: string;
  version: string;
  created_at: string;
  seed: number;
  features: readonly string[];
  n_features: number;
  scaler: {
    mean: readonly number[];
    scale: readonly number[];
  };
  coef: ReadonlyArray<readonly number[]>;
  intercept: readonly number[];
  classes: readonly number[];
  class_map?: Record<string, string>;
  metadata: NFLModelMetadata;
}

export interface NFLSnapshotRow {
  season?: number;
  week?: number;
  home_team?: string;
  away_team?: string;
  features: readonly (number | null)[];
  probs_python?: readonly number[];
}

export interface NFLSnapshotFile {
  generated_at: string;
  n: number;
  rows: Record<string, NFLSnapshotRow>;
}

export interface FootballPredictionRequest {
  sport: "football";
  row: SnapshotRow;
  model: ModelArtifact;
  marketProbs?: readonly number[] | null;
  baseRates?: BaseRates;
  mode?: PredictionMode;
  hybridAlpha?: number;
}

export interface NFLPredictionRequest {
  sport: "nfl";
  row: NFLSnapshotRow;
  model: NFLModelArtifact;
}

export type PredictionRequest = FootballPredictionRequest | NFLPredictionRequest;
