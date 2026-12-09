export interface CalibrationSample {
  readonly p: number;
  readonly hit: boolean;
}

export interface CalibrationBucketRow {
  readonly key: string;
  readonly label: string;
  readonly minP: number;
  readonly maxP: number;
  readonly count: number;
  readonly hits: number;
  readonly meanPredicted: number;
  readonly observedRate: number;
  readonly gapPts: number;
}

export interface ModelCalibrationSummary {
  readonly total: number;
  readonly hits: number;
  readonly overallHitRate: number;
  readonly meanPredicted: number;
  readonly brierScore: number | null;
  readonly ece: number | null;
  readonly buckets: readonly CalibrationBucketRow[];
}

const BUCKET_DEFS = [
  { key: "b35", label: "35–49 %", minP: 0, maxP: 0.5 },
  { key: "b50", label: "50–59 %", minP: 0.5, maxP: 0.6 },
  { key: "b60", label: "60–69 %", minP: 0.6, maxP: 0.7 },
  { key: "b70", label: "70–79 %", minP: 0.7, maxP: 0.8 },
  { key: "b80", label: "80 %+", minP: 0.8, maxP: 1.01 },
] as const;

export function computeModelCalibration(
  samples: readonly CalibrationSample[],
): ModelCalibrationSummary {
  const valid = samples.filter((s) => Number.isFinite(s.p) && s.p > 0 && s.p < 1);
  const total = valid.length;
  if (total === 0) {
    return {
      total: 0,
      hits: 0,
      overallHitRate: 0,
      meanPredicted: 0,
      brierScore: null,
      ece: null,
      buckets: [],
    };
  }

  let totalHits = 0;
  let sumP = 0;
  let sumBrier = 0;

  for (const s of valid) {
    const y = s.hit ? 1 : 0;
    totalHits += y;
    sumP += s.p;
    sumBrier += (s.p - y) ** 2;
  }

  const buckets: CalibrationBucketRow[] = [];
  let weightedEce = 0;

  for (const def of BUCKET_DEFS) {
    const inBucket = valid.filter((s) => s.p >= def.minP && s.p < def.maxP);
    if (inBucket.length === 0) continue;
    const hits = inBucket.filter((s) => s.hit).length;
    const meanPredicted = inBucket.reduce((acc, s) => acc + s.p, 0) / inBucket.length;
    const observedRate = hits / inBucket.length;
    weightedEce += (inBucket.length / total) * Math.abs(observedRate - meanPredicted);
    buckets.push({
      key: def.key,
      label: def.label,
      minP: def.minP,
      maxP: def.maxP,
      count: inBucket.length,
      hits,
      meanPredicted,
      observedRate,
      gapPts: Math.round((observedRate - meanPredicted) * 1000) / 10,
    });
  }

  return {
    total,
    hits: totalHits,
    overallHitRate: totalHits / total,
    meanPredicted: sumP / total,
    brierScore: Math.round((sumBrier / total) * 1000) / 1000,
    ece: Math.round(weightedEce * 1000) / 1000,
    buckets,
  };
}
